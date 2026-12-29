// Everything the ranking service keeps, in one SQLite file. No address and no key is stored as it is: a player is
// the hash of the key their browser made, and an address is hashed with a salt that is deleted when its day is over.
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {BOARD_SIZE,REPLAY_DAYS,REPLAY_TOTAL_BYTES,REPORTS_TO_HIDE,SCORE_DAYS,sha256} from './limits.js';

const DAY=86_400_000;
const TABLES=`
CREATE TABLE IF NOT EXISTS facts(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS days(day TEXT PRIMARY KEY,conditions INTEGER NOT NULL,task TEXT NOT NULL,rules TEXT NOT NULL,salt TEXT) STRICT;
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,tag TEXT NOT NULL UNIQUE,name TEXT,skeleton TEXT UNIQUE,masked INTEGER NOT NULL DEFAULT 0,
 renamed_day TEXT,renames INTEGER NOT NULL DEFAULT 0,seen INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,day TEXT NOT NULL,issued INTEGER NOT NULL,
 sent INTEGER,state TEXT NOT NULL,reason TEXT,score INTEGER,shots INTEGER,hits INTEGER,accuracy REAL,signals TEXT,play TEXT,file BLOB,tries INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE INDEX IF NOT EXISTS runs_board ON runs(day,state,score DESC);
CREATE INDEX IF NOT EXISTS runs_player ON runs(player,day);
CREATE INDEX IF NOT EXISTS runs_play ON runs(play);
CREATE TABLE IF NOT EXISTS address_use(day TEXT NOT NULL,address TEXT NOT NULL,starts INTEGER NOT NULL,PRIMARY KEY(day,address)) STRICT;
CREATE TABLE IF NOT EXISTS address_names(day TEXT NOT NULL,address TEXT NOT NULL,players INTEGER NOT NULL,PRIMARY KEY(day,address)) STRICT;
CREATE TABLE IF NOT EXISTS reports(target TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,reporter TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,address TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(target,reporter,kind)) STRICT;
`;
/** Best first: score, then accuracy, then who did it earlier. */
const ORDER='score DESC,accuracy DESC,sent ASC,id ASC';
const BEST=`SELECT * FROM (SELECT *,ROW_NUMBER() OVER (PARTITION BY player ORDER BY ${ORDER}) AS nth FROM runs WHERE day=? AND state='counted') WHERE nth=1`;

export class Store {
 constructor(path=':memory:'){
  this.db=new DatabaseSync(path);
  // secure_delete: deleted rows are overwritten, not only unlinked.
  this.db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;PRAGMA secure_delete=ON;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA cache_size=-4000;');
  this.db.exec(TABLES);this.prepared=new Map();
 }
 q(sql){let s=this.prepared.get(sql);if(!s){s=this.db.prepare(sql);this.prepared.set(sql,s);}return s;}
 atomic(work){this.db.exec('BEGIN IMMEDIATE');try{const v=work();this.db.exec('COMMIT');return v;}catch(error){this.db.exec('ROLLBACK');throw error;}}
 close(){this.db.close();}

 /** 13.56: when tickets started to carry their own seed. Set once, the first time a version that knows it starts. */
 ownSeedsSince(now){
  this.q("INSERT OR IGNORE INTO facts VALUES('own-seeds-since',?)").run(String(now));
  return Number(this.q("SELECT value FROM facts WHERE key='own-seeds-since'").get().value);
 }
 /** A secret made once and kept with the data, for a service that was given none. */
 secret(){
  this.q("INSERT OR IGNORE INTO facts VALUES('secret',?)").run(randomBytes(32).toString('hex'));
  return this.q("SELECT value FROM facts WHERE key='secret'").get().value;
 }
 /** The day's task, written down once: a new version of the game that starts at noon does not change it. */
 day(day,plan){
  this.q('INSERT OR IGNORE INTO days VALUES(?,?,?,?,?)').run(day,plan.conditions,plan.task,plan.rules,randomBytes(16).toString('hex'));
  return this.savedDay(day);
 }
 savedDay(day){const row=this.q('SELECT day,conditions,task,rules FROM days WHERE day=?').get(day);return row&&{...row};}
 addressOf(day,address){
  const salt=this.q('SELECT salt FROM days WHERE day=?').get(day)?.salt;
  return salt?sha256(salt+address).slice(0,32):null;
 }

 player(id){return this.q('SELECT * FROM players WHERE id=?').get(id);}
 /** false when somebody has a name that reads the same; 'address' (13.56) when this address made its new players for the day. */
 setName(id,name,skeleton,day,now,{address=null,limit=Infinity}={}){
  return this.atomic(()=>{
   const taken=this.q('SELECT id FROM players WHERE skeleton=?').get(skeleton);
   if(taken&&taken.id!==id)return false;
   const before=this.player(id);
   if(!before&&address){
    const made=this.q('SELECT players FROM address_names WHERE day=? AND address=?').get(day,address)?.players??0;
    if(made>=limit)return 'address';
    this.q('INSERT INTO address_names VALUES(?,?,1) ON CONFLICT(day,address) DO UPDATE SET players=players+1').run(day,address);
   }
   if(!before)this.q('INSERT INTO players(id,tag,name,skeleton,renamed_day,renames,seen) VALUES(?,?,?,?,?,0,?)').run(id,randomBytes(9).toString('base64url'),name,skeleton,day,now);
   else if(before.name!==name){
    this.q('UPDATE players SET name=?,skeleton=?,masked=0,renames=CASE WHEN renamed_day=? THEN renames+1 ELSE 1 END,renamed_day=?,seen=? WHERE id=?').run(name,skeleton,day,day,now,id);
    // Reports about the old name say nothing about the new one.
    this.q("DELETE FROM reports WHERE target=? AND kind='name'").run(id);
   }
   return true;});
 }
 started(player,day){return this.q('SELECT COUNT(*) AS n FROM runs WHERE player=? AND day=?').get(player,day).n;}
 /** Uses up one start, or says whose limit is reached. Checked and written together, so two requests at once cannot both take the last. */
 start({id,player,day,address,now,limit,addressLimit}){
  return this.atomic(()=>{
   if(this.started(player,day)>=limit)return 'attempts';
   const use=this.q('SELECT starts FROM address_use WHERE day=? AND address=?').get(day,address)?.starts??0;
   if(use>=addressLimit)return 'address';
   this.q('INSERT INTO address_use VALUES(?,?,1) ON CONFLICT(day,address) DO UPDATE SET starts=starts+1').run(day,address);
   this.q("INSERT INTO runs(id,player,day,issued,state) VALUES(?,?,?,?,'open')").run(id,player,day,now);
   this.q('UPDATE players SET seen=? WHERE id=?').run(now,player);
   return null;});
 }
 run(id){return this.q('SELECT id,player,day,issued,sent,state,reason,score,shots,hits,accuracy FROM runs WHERE id=?').get(id);}
 /** Takes the file once; false when the ticket was used before. */
 submit(id,file,now){return this.q("UPDATE runs SET state='waiting',file=?,sent=? WHERE id=? AND state='open'").run(file,now,id).changes===1;}
 waiting(){return this.q("SELECT COUNT(*) AS n FROM runs WHERE state='waiting'").get().n;}
 /** The run that has waited longest. Counts the try first: a file that takes the process down is not tried for ever. */
 next(){
  const row=this.q("SELECT id,day,issued,file,tries FROM runs WHERE state='waiting' ORDER BY sent,id LIMIT 1").get();
  if(row)this.q('UPDATE runs SET tries=tries+1 WHERE id=?').run(row.id);
  return row;
 }
 again(id){this.q('UPDATE runs SET tries=tries-1 WHERE id=?').run(id);}
 refuse(id,reason){this.q("UPDATE runs SET state='refused',reason=?,file=NULL WHERE id=?").run(reason,id);}
 finish(id,run){
  return this.atomic(()=>{
   const row=this.q("SELECT player,day FROM runs WHERE id=? AND state='waiting'").get(id);
   if(!row)return; // deleted by its owner while it was being checked
   if(this.q("SELECT 1 AS x FROM runs WHERE play=? AND id<>? AND state IN('counted','review','hidden')").get(run.play,id))return this.refuse(id,'copy');
   this.q('UPDATE runs SET state=?,score=?,shots=?,hits=?,accuracy=?,signals=?,play=? WHERE id=?')
    .run(run.signals.length?'review':'counted',run.score,run.shots,run.hits,run.accuracy,run.signals.length?JSON.stringify(run.signals):null,run.play,id);
   this.keepBestFile(row.player,row.day);});
 }
 /** Only the run that is on the board keeps its replay, and one that waits for a look. */
 keepBestFile(player,day){
  this.q(`UPDATE runs SET file=NULL WHERE player=? AND day=? AND state='counted' AND id<>(SELECT id FROM runs WHERE player=? AND day=? AND state='counted' ORDER BY ${ORDER} LIMIT 1)`).run(player,day,player,day);
 }

 board(day){
  return this.q(`SELECT p.tag,p.name,p.masked,b.player,b.score,b.accuracy FROM (${BEST}) b JOIN players p ON p.id=b.player ORDER BY b.score DESC,b.accuracy DESC,b.sent,b.id LIMIT ${BOARD_SIZE}`).all(day)
   .map((r,i)=>({...r,rank:i+1}));
 }
 count(day){return this.q("SELECT COUNT(DISTINCT player) AS n FROM runs WHERE day=? AND state='counted'").get(day).n;}
 standing(day,player){
  const best=this.q(`SELECT score,accuracy,sent,id FROM runs WHERE day=? AND player=? AND state='counted' ORDER BY ${ORDER} LIMIT 1`).get(day,player);
  if(!best)return null;
  const ahead=this.q(`SELECT COUNT(*) AS n FROM (${BEST}) WHERE score>? OR score=? AND (accuracy>? OR accuracy=? AND (sent<? OR sent=? AND id<?))`)
   .get(day,best.score,best.score,best.accuracy,best.accuracy,best.sent,best.sent,best.id).n;
  return {rank:ahead+1,score:best.score,accuracy:best.accuracy};
 }

 report({tag,reporter,kind,address,now}){
  return this.atomic(()=>{
   const target=this.q('SELECT id FROM players WHERE tag=?').get(tag)?.id;
   if(!target||target===reporter)return false;
   if(!this.q("SELECT 1 AS x FROM runs WHERE player=? AND state='counted' LIMIT 1").get(reporter))return 'unproven';
   this.q('INSERT OR IGNORE INTO reports VALUES(?,?,?,?,?)').run(target,reporter,kind,address,now);
   const from=this.q('SELECT COUNT(DISTINCT address) AS n FROM reports WHERE target=? AND kind=?').get(target,kind).n;
   // A score is not hidden by reports: friends could remove whoever is ahead of them. It goes to the review list.
   if(kind==='name'&&from>=REPORTS_TO_HIDE)this.q('UPDATE players SET masked=1 WHERE id=? AND masked=0').run(target);
   return true;});
 }
 forget(player){this.q('DELETE FROM players WHERE id=?').run(player);}

 reviewList(){
  return {
   runs:this.q(`SELECT r.id,r.day,r.state,p.tag,p.name,r.score,r.shots,r.hits,r.signals,r.file IS NOT NULL AS replay,(SELECT COUNT(*) FROM reports WHERE target=p.id AND kind='score') AS reports
    FROM runs r JOIN players p ON p.id=r.player WHERE r.state='review' OR r.state='counted' AND EXISTS(SELECT 1 FROM reports WHERE target=p.id AND kind='score') ORDER BY r.day DESC,r.score DESC LIMIT 200`).all(),
   names:this.q("SELECT tag,name,masked,(SELECT COUNT(*) FROM reports WHERE target=players.id AND kind='name') AS reports FROM players WHERE masked=1 OR EXISTS(SELECT 1 FROM reports WHERE target=players.id AND kind='name') LIMIT 200").all(),
  };
 }
 decide(kind,id,keep){
  return this.atomic(()=>{
   if(kind==='name'){
    const target=this.q('SELECT id FROM players WHERE tag=?').get(id)?.id;if(!target)return false;
    // masked=2 stays until the player picks another name, and frees nothing: the name is still taken.
    this.q('UPDATE players SET masked=? WHERE id=?').run(keep?0:2,target);
    this.q("DELETE FROM reports WHERE target=? AND kind='name'").run(target);return true;
   }
   const row=this.q("SELECT player,day FROM runs WHERE id=? AND state IN('review','counted','hidden')").get(id);if(!row)return false;
   this.q('UPDATE runs SET state=? WHERE id=?').run(keep?'counted':'hidden',id);
   this.q("DELETE FROM reports WHERE target=? AND kind='score'").run(row.player);
   this.keepBestFile(row.player,row.day);return true;});
 }
 file(id){return this.q('SELECT file FROM runs WHERE id=?').get(id)?.file??null;}

 /** Deletes what is past its time. `today` is the current challenge day. */
 clean(now,today){
  this.atomic(()=>{
   const old=now-SCORE_DAYS*DAY;
   this.q('DELETE FROM runs WHERE issued<?').run(old);
   this.q("UPDATE runs SET state='expired' WHERE state='open' AND issued<?").run(now-DAY);
   this.q("UPDATE runs SET file=NULL WHERE sent<? AND file IS NOT NULL AND state<>'waiting'").run(now-REPLAY_DAYS*DAY);
   this.q('DELETE FROM reports WHERE at<?').run(old);
   this.q('DELETE FROM players WHERE seen<? AND NOT EXISTS(SELECT 1 FROM runs WHERE player=players.id)').run(old);
   this.q('DELETE FROM address_use WHERE day<?').run(today);
   this.q('DELETE FROM address_names WHERE day<?').run(today);
   this.q('UPDATE days SET salt=NULL WHERE day<?').run(today);
   this.q('DELETE FROM days WHERE day<? AND NOT EXISTS(SELECT 1 FROM runs WHERE runs.day=days.day)').run(today);
   // Too much data in total: the oldest replays go first. The scores stay.
   let total=this.q("SELECT COALESCE(SUM(LENGTH(file)),0) AS n FROM runs WHERE state<>'waiting'").get().n;
   if(total>REPLAY_TOTAL_BYTES)for(const r of this.q("SELECT id,LENGTH(file) AS n FROM runs WHERE file IS NOT NULL AND state<>'waiting' ORDER BY sent").all()){
    if(total<=REPLAY_TOTAL_BYTES)break;
    this.q('UPDATE runs SET file=NULL WHERE id=?').run(r.id);total-=r.n;}
  });
  this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
 }
}
