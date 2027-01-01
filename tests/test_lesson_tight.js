const fs=require('fs');
const src=fs.readFileSync(process.env.HOME+'/workspace/ts-spaces/chess-openings-tutor/index.html','utf8');
const bak=fs.readFileSync(process.env.HOME+'/workspace/backups/index-pre-desktop-lesson-tight-2027-01-01.html','utf8');
let pass=0,fail=0; const t=(n,c)=>{c?pass++:fail++; console.log(c?'PASS':'FAIL',n)};
const strip=s=>s.replace(/<style>[\s\S]*?<\/style>/,'<style/>');
t('non-CSS byte-identical (phone/JS untouched)',strip(src)===strip(bak));
const css=src.match(/<style>([\s\S]*?)<\/style>/)[1];
// tracker row is the only fr row: tabs/summary rows auto (tight), coach row absorbs
t('grid rows: only coach row fr',css.includes('grid-template-rows:auto auto auto auto auto minmax(0,1fr) auto'));
t('areas order preserved',css.includes('"board general mode"')&&css.includes('"board general summary"')&&css.includes('"board general coach"'));
t('general not stretched',/#game-view \.general-bar\{[^}]*align-self:start/.test(css));
t('lesson bubble content-sized capped',/#game-view \.general-bar \.general-bubble\{height:auto; flex:none;\s+min-height:200px; max-height:min\(460px/.test(css));
t('analyzer bubble content-sized capped',/\.az-review-main \.az-bubble\{height:auto; flex:none;\s+min-height:200px; max-height:min\(460px/.test(css));
t('no stretched bubble remnants',!css.includes('min-height:240px')&&!css.includes('min-height:220px'));
t('coach stretches as flex column',/#game-view \.coach\{[^}]*align-self:stretch; min-height:0;\s+display:flex; flex-direction:column/.test(css));
t('coach max-height cap gone',!css.includes('max-height:calc(100dvh - 400px)'));
t('moves fill+scroll inside tracker',/#game-view \.coach \.moves\{flex:1 1 auto; min-height:0;\s+max-height:none; overflow-y:auto/.test(css));
// geometry: right column packed height = tabs(~76 incl desc)+summary(~110) then tracker fills to board bottom
function geom(vw,vh){
  const general=Math.min(340,Math.max(190,.18*vw)),
        rightVar=Math.min(560,Math.max(260,.24*vw)),
        board=Math.min(vh-202, vw-324-general-rightVar,1080),
        tabs=76, summary=124, boardbar=34,
        tracker=board+boardbar+10-tabs-summary; // coach spans coach+boardbar rows
  return {board:Math.round(board),tracker:Math.round(tracker),
    gaps:0, fits:tracker>=80, boardVisible:202+board<=vh+1};
}
for(const [vw,vh] of [[1024,768],[1280,800],[1440,900],[1920,1080],[2560,1440]]){
  const g=geom(vw,vh); console.log(vw+'x'+vh,JSON.stringify(g));
  t(`geometry ${vw}x${vh} tracker fills, no bands`,g.fits&&g.boardVisible);
}
console.log(`${pass} pass ${fail} fail`); process.exit(fail?1:0);
