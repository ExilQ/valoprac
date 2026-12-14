import {readFileSync,existsSync,readdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=resolve('dist-client');
const read=p=>readFileSync(join(root,p),'utf8');
const release=JSON.parse(read('release.json'));
assert.equal(release.version,JSON.parse(readFileSync('package.json','utf8')).version);
assert(release.features.includes('free-practice'));
const html=read('index.html');
assert(html.includes('lang="ko"'));
assert(html.includes('VALOPRAC'));
assert(html.includes('https://valoprac.trade/'));
for(const match of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g))assert(existsSync(join(root,match[1])),match[1]);
const manifest=JSON.parse(read('.vite/manifest.json'));
for(const value of Object.values(manifest)){assert(existsSync(join(root,value.file)),value.file);for(const css of value.css??[])assert(existsSync(join(root,css)),css);}
assert(Object.keys(manifest).some(k=>k.includes('GameStage')),'3D gameplay must be emitted as a real dynamic chunk');
for(const file of readdirSync(join(root,'assets'))){const path=join(root,'assets',file);assert(!file.endsWith('.map'),'Public sourcemaps must not be emitted');assert(statSync(path).size<2_000_000,`Unexpected large asset: ${file}`);if(file.endsWith('.js'))assert(!/sk-(?:proj-)?[A-Za-z0-9_-]{30,}/.test(readFileSync(path,'utf8')),'Potential API key in browser output');}
// 13.12: Cloudflare serves static files up to 25 MiB; the HD gun models split larger guns across files.
const walkModels=dir=>{if(!existsSync(dir))return;for(const item of readdirSync(dir,{withFileTypes:true})){const path=join(dir,item.name);
  if(item.isDirectory())walkModels(path);else assert(statSync(path).size<25*1048576,`Model file over 25 MiB: ${path}`);}};
walkModels(join(root,'models'));
const tactical=JSON.parse(read('tactical-validation.json'));assert.equal(tactical.release,release.version);assert.equal(tactical.ads.length,2);assert(tactical.ads.every(x=>x.blocked===0));assert(read('tactical-guide.html').includes('톡브레이킹 순서'));
assert(read('guide.html').includes('자체 제작 대체음'));
assert(read('footsteps.html').includes('누적'));
assert(read('aim-methodology.html').includes('실제 참가자의 향상 효과는 미검증'));
const aim=JSON.parse(read('aim-validation.json'));assert.equal(aim.release,release.version);assert(aim.tests.passed);assert.equal(aim.humanEvidence.participants,0);assert.equal(aim.humanEvidence.humanEffectivenessVerified,false);assert(Object.keys(manifest).some(k=>k.includes('AimDashboard')),'Aim science must be a lazy connected module');
assert(readdirSync(join(root,'assets')).some(f=>f.includes('analysis.worker')),'Completed trajectory analysis needs its worker chunk');
assert.equal(JSON.parse(read('footstep-calibration.json')).actualValorantMeasured,false);
assert(read('_headers').includes('immutable'));
assert(read('_redirects').includes('/index.html 200'));
for(const route of ['training','settings','statistics','results','weapons','unreal','tools','maps']){
 const document=read(`${route}/index.html`);
 assert(document.includes('<meta name="robots" content="noindex,follow">'));
 assert.equal(document.replace('<meta name="robots" content="noindex,follow">','<meta name="robots" content="index,follow,max-image-preview:large">'),html,'Search exclusion must preserve the application document');
}
assert(read('aim/index.html').includes('<link rel="canonical" href="https://valoprac.trade/aim.html">'));
assert.equal(read('aim/index.html'),read('aim.html'));
assert(existsSync(join(root,'downloads/valoprac-unreal-source.zip')));
assert(Object.keys(manifest).some(k=>k.includes('EpicSession')),'Official streaming client must remain lazy loaded');
assert.equal(JSON.parse(read('streaming-config.json')).enabled,release.unreal.productionEnabled,'Release metadata must match the actual streaming configuration');
console.log(JSON.stringify({release:release.version,manifestEntries:Object.keys(manifest).length,assetCount:readdirSync(join(root,'assets')).length,passed:true}));

const precision=JSON.parse(read('precision-validation.json'));assert.equal(precision.release,release.version);assert.equal(precision.algorithm,'aim-2.0.0');assert.equal(precision.optimizer.humanParticipants,0);assert.equal(precision.optimizer.profiles,9);assert.equal(precision.optimizer.methods.length,4);assert.equal(precision.tests.passed,true);assert(Object.keys(manifest).some(k=>k.includes('TacticalAssessment')),'Real FPS calibration must load on demand');

const combat=JSON.parse(read('combat-validation.json'));assert.equal(combat.release,release.version);assert.equal(combat.tests.passed,true);assert.equal(combat.nativeParityVerified,false);assert.equal(combat.humanFairnessVerified,false);assert.equal(combat.browserQA.passed,true);assert(combat.browserQA.layouts.length>=8);assert(read('tactical-guide.html').includes('버니합 훈련'));assert(read('tactical-guide.html').includes('월샷 훈련'));
const movement=JSON.parse(read('movement-validation.json'));assert.equal(movement.release,release.version);assert.equal(movement.tests.passed,true);assert.equal(movement.browserQA.passed,true);assert.equal(movement.trustedInput.passed,true);assert.equal(movement.browserQA.layouts.length,32);assert(movement.trajectories.renderEquality.every(x=>x.equal));assert.equal(release.movement.defaultProfile,'valorant');assert.equal(movement.newMapsOrModes,0);assert(read('tactical-guide.html').includes('id="movement-09"'));assert(existsSync(join(root,'movement-trajectories.svg')));
const corrections=JSON.parse(read('corrections-validation.json'));assert.equal(corrections.release,release.version);assert.equal(corrections.browserQA.passed,true);assert.equal(corrections.browserQA.layouts.length,40);assert.equal(corrections.trustedInput.audio.passed,true);assert.equal(corrections.limits.nativeSilentJumpVerified,false);assert(read('tactical-guide.html').includes('id="corrections-0901"'));
const roadmap=JSON.parse(read('roadmap-validation.json'));assert.equal(roadmap.release,release.version);assert.equal(roadmap.patchLabel,release.patchLabel);assert(roadmap.tests.passed&&roadmap.gates.correctnessSoftwarePassed&&roadmap.gates.soundAndHardwareSoftwarePassed&&roadmap.gates.platformSoftwarePassed);assert.equal(roadmap.gates.fullPhysicalAcceptanceVerified,false);assert.equal(roadmap.stage3.sharedSimulationVersion,'valoprac-replay-simulation-3');assert(roadmap.stage3.oneMinuteReplay.verification.passed&&roadmap.stage3.oneMinuteReplay.gzipBytes<=200000);assert.equal(roadmap.stage3.browser.hudLayouts,40);assert.equal(new Set(roadmap.stage3.scenarios.map(x=>x.route)).size,9);assert.equal(roadmap.stage3.browser.exercise.passed,true);assert.equal(roadmap.limits.physicalInputLatencyVerified,false);assert.equal(roadmap.calibration.walkingRatio.changed,false);assert.equal(roadmap.calibration.walkingLanding.changed,false);assert(read('tactical-guide.html').includes('id="roadmap-10"'));for(const part of ['TrainingPlatform','ReplayViewer'])assert(Object.keys(manifest).some(k=>k.includes(part)),`${part} must remain lazy emitted code`);
const ui=JSON.parse(read('interface-validation.json'));assert.equal(ui.release,release.version);assert.equal(ui.patchLabel,release.patchLabel);assert(ui.tests.passed&&ui.responsive.allPassed&&ui.workflows.passed);assert.equal(ui.themes.default,'light');assert.equal(ui.captureRelease,'11.0.0');assert.equal(ui.preservation.captureRelease,'11.0.0');assert.equal(ui.preservation.mechanicalCompatibilityVersion,'10.0.0');assert.equal(ui.currentSimulation.gameVersion,release.interface.gameplayCompatibilityVersion);assert.equal(ui.currentSimulation.simulationVersion,release.roadmap.replay.simulationVersion);assert.equal(ui.readability.failedText,0);assert(ui.readability.textMinimum>=4.5&&ui.readability.boundaryMinimum>=3);assert.equal(read('precision-tokens.css'),readFileSync('src/ui/tokens.css','utf8'));assert(read('interface-comparison.html').includes('1366'));assert(html.includes('data-theme-preference'));assert(html.includes('valoprac-interface-theme-v1'));assert(existsSync(join(root,'interface-theme.js')));assert.equal(release.interface.settingsCategories,8);
const initialChunks=new Set(['index.html']);
for(const path of initialChunks)for(const dependency of manifest[path]?.imports??[])initialChunks.add(dependency);
for(const path of ['src/i18n/catalog.en.json','src/i18n/patches.en.json']){
 const translation=manifest[path];
 assert(translation?.isDynamicEntry,'The English catalog must be a dynamic entry: '+path);
 assert(!initialChunks.has(path),'Korean startup must not load an English catalog: '+path);
 assert(!html.includes(translation.file),'English text must not be preloaded in the HTML');
}

const physics12=JSON.parse(read('physics-materials-validation.json'));assert.equal(physics12.release,release.version);assert.equal(physics12.patchLabel,release.patchLabel);assert.equal(physics12.simulation.version,release.roadmap.replay.simulationVersion);assert.equal(physics12.simulation.materialPhysicsVersion,'physical-surfaces-1.0.0');assert.equal(physics12.simulation.fixedHz,120);assert.equal(physics12.simulation.acceptedLegacy[0].simulationVersion,'valoprac-replay-simulation-2');assert(physics12.tests.passed&&physics12.measuredReleaseEvidence.gates.completed);assert.equal(physics12.queries.parity.mismatches,0);assert.equal(physics12.wasm.productionAdopted,false);assert.equal(physics12.limits.hardwareFPSVerified,false);assert.equal(release.physicsMaterials.visualFamilies,15);assert.equal(release.physicsMaterials.physicalSurfaces,22);assert(read('physics-materials.html').includes('12.00'));assert(read('physics-materials.html').includes('소프트웨어'));assert(!Object.keys(manifest).some(k=>k.includes('dev/materials')||k.includes('engine-audit')||k.includes('character-audit')),'Development showcases must not become production entry chunks');

assert.equal(physics12.simulation.acceptedLegacy[0].gameVersion,'10.0.0');assert.equal(physics12.simulation.acceptedLegacy[0].rules,'legacy-v2');
assert.equal(physics12.visualComparison.rows.length,6);assert(physics12.visualComparison.rows.every(row=>row.decodedPixelsIdentical||row.recompressed?.encoding==='lossy-webp'&&/^[0-9a-f]{64}$/.test(row.originalDeliverySHA256)));
for(const row of physics12.visualComparison.rows){const bytes=readFileSync(join(root,row.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),row.deliverySHA256,'Material comparison must match its recorded delivery bytes');assert(read('physics-materials.html').includes(row.url));}


const graphics=JSON.parse(read(release.graphicsReview.report.slice(1)));
assert.equal(graphics.release,'12.0.4');
assert(graphics.passed&&graphics.firstShot.passed&&graphics.cleanup.canvasCount===0);
assert.equal(graphics.pairs.length,5);
for(const pair of graphics.pairs){
 assert(pair.simulationStateMatched&&pair.after.geometryBytes<pair.before.geometryBytes);
 assert.deepEqual(pair.after.drawCalls,pair.before.drawCalls);
 assert.deepEqual(pair.after.triangles,pair.before.triangles);
 assert(pair.after.materialTextureBytesEstimate<=pair.before.materialTextureBytesEstimate);
}
assert.equal(graphics.showcase.length,4);
assert(graphics.showcase.every(row=>row.families===15));
console.log(JSON.stringify({graphicsValidation:true,maps:graphics.pairs.length,showcasePresets:graphics.showcase.length}));

const obstacles=JSON.parse(read(release.obstacleReview.report.slice(1)));
assert.equal(obstacles.release,'12.0.5');
assert.equal(obstacles.baseline,'12.0.4');
assert.equal(release.obstacleReview.simulationRulesChanged,false);
assert(obstacles.passed&&obstacles.firstShot.passed&&obstacles.cleanup.canvasCount===0);
assert.equal(obstacles.pairs.length,4);
for(const {before,after} of obstacles.pairs){
 assert.deepEqual(after.settings,before.settings);
 assert.deepEqual(after.camera,before.camera);
 assert.deepEqual(after.authority,before.authority);
 assert(after.preparationAuthorityUnchanged&&after.shaderProgramsAddedDuringFrames===0);
 assert(after.geometryBytes<before.geometryBytes&&after.triangles.max<before.triangles.max);
 assert(after.drawCalls.max<=before.drawCalls.max+1);
}
const peeking=obstacles.pairs.find(pair=>pair.map==='complex');
assert(peeking&&peeking.after.drawCalls.max<peeking.before.drawCalls.max);
console.log(JSON.stringify({obstacleValidation:true,scenePresets:obstacles.pairs.length}));

const characters=JSON.parse(read(release.characterReview.report.slice(1)));
assert.equal(characters.release,'12.0.6');
assert.equal(characters.baseline,'12.0.5');
assert.equal(release.characterReview.geometryVersion,'field-agent-1');
assert(characters.passed&&characters.alignment.falsePositive===0&&characters.alignment.falseNegative===0);
assert.equal(characters.pairs.length,7);
for(const {before,after} of characters.pairs){
 assert.deepEqual(after.camera,before.camera);
 assert.deepEqual(after.viewport,before.viewport);
 assert.equal(after.drawCalls,before.drawCalls);
 assert.equal(after.programs,0);
 assert(after.geometryBytes<before.geometryBytes*.4);
}
for(const pair of characters.pairs.filter(pair=>pair.pose==='lane'))assert(pair.after.triangles<=pair.before.triangles*1.13);
console.log(JSON.stringify({characterValidation:true,scenePresets:characters.pairs.length}));

const agent=JSON.parse(read(release.agentReview.report.slice(1)));
assert.equal(agent.release,release.agentReview.captureRelease);
assert.equal(agent.geometryVersion,release.agentReview.geometryVersion);
assert.equal(agent.baseline,characters.release);
assert(agent.passed&&agent.alignment.sampledRays>=12480&&agent.alignment.falsePositive===0&&agent.alignment.falseNegative===0);
assert.equal(agent.pairs.length,7);
for(const {before,after} of agent.pairs){
 assert.deepEqual(after.camera,before.camera);
 assert.deepEqual(after.viewport,before.viewport);
 assert.equal(after.drawCalls,before.drawCalls);
 assert.equal(after.programs,0);
 assert(after.geometryBytes<96*1024);
}
