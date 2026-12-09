const fs=require('fs'),{execSync}=require('child_process');const b=JSON.parse(fs.readFileSync('src/tests/fixtures/long-lines-baseline.json'));
const files=execSync('git diff --name-only HEAD; git ls-files --others --exclude-standard',{encoding:'utf8'}).split('\n').filter(f=>/^src\/.*\.tsx?$/.test(f)&&fs.existsSync(f));
for(const f of files){const lines=fs.readFileSync(f,'utf8').split('\n');const n=lines.filter(l=>l.length>200).length;const flag=n>(b[f]??0)?'  <-- OVER':'';console.log(f,n,'baseline',b[f]??0,flag);if(flag)lines.forEach((l,i)=>{if(l.length>200)console.log('   ',i+1,l.length)});}
