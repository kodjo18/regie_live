// Petite page affichée sur l'ordinateur de la chapelle, et seulement là.
export const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Régie Live - Ordinateur de la chapelle</title>
<style>*{box-sizing:border-box}body{margin:0;background:#EDF2F6;color:#14283A;font:18px/1.45 Verdana,sans-serif}main{max-width:560px;margin:0 auto;padding:40px 20px;display:flex;flex-direction:column;gap:20px}h1{font-size:28px;margin:0}p{margin:0}
.carte{background:#fff;border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:18px}label.champ{display:flex;flex-direction:column;gap:8px;font-weight:700}input[type=text]{font:inherit;min-height:56px;border:2px solid #6B7F90;border-radius:10px;padding:0 14px;width:100%}small{color:#43586A;font-size:15px;font-weight:400}
button{font:inherit;font-weight:700;font-size:20px;min-height:60px;border:0;border-radius:12px;background:#0B5C8E;color:#fff;cursor:pointer}button:disabled{background:#D3DEE7;color:#43586A}button.lien{background:none;color:#0B5C8E;font-size:17px;font-weight:400;text-decoration:underline;min-height:48px}
:is(button,input):focus-visible{outline:4px solid #F2A900;outline-offset:2px}.ligne{display:flex;gap:14px;align-items:center}.rond{flex:none;width:20px;height:20px;border-radius:50%;background:#A65300}.ok .rond{background:#1E7145}.coche{display:flex;gap:12px;align-items:center;min-height:48px}.coche input{width:26px;height:26px;accent-color:#0B5C8E}
#erreur{color:#A61B1B;font-weight:700}[hidden]{display:none!important}</style></head><body><main>
<h1>Régie Live</h1><p>Ordinateur de la chapelle</p>
<form id="lier" class="carte" hidden><p>Dans Régie Live, ouvrez <b>Paramètres</b>, <b>Ordinateur et vMix</b>, puis <b>Relier un ordinateur</b>. Recopiez ici ce qui est affiché.</p>
<label class="champ">Adresse de Régie Live<input type="text" id="adresse" autocomplete="off" spellcheck="false"></label>
<label class="champ">Code<input type="text" id="code" inputmode="numeric" autocomplete="off"><small>6 chiffres</small></label>
<p id="erreur" role="alert" hidden></p><button id="b">Relier cet ordinateur</button><button type="button" class="lien" id="annuler" hidden>Annuler</button></form>
<div id="etat" class="carte" hidden><div class="ligne" id="l1"><span class="rond"></span><b id="t1"></b></div><div class="ligne" id="l2"><span class="rond"></span><b id="t2"></b></div><p id="aide" hidden></p><p id="live" hidden><b>Un live est en cours.</b> N'éteignez pas cet ordinateur et ne fermez pas vMix.</p>
<label class="coche" id="lauto"><input type="checkbox" id="auto"> Ouvrir Régie Live à chaque démarrage de Windows</label>
<p>Laissez ce programme ouvert. Vous pouvez fermer cette page.</p><button type="button" class="lien" id="autre">Relier à une autre adresse</button></div>
</main><script>
const $=(i)=>document.getElementById(i);let forcer=false,premier=true;
const poster=async(u,d)=>{const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)});const j=await r.json();if(!r.ok)throw new Error(j.erreur);return j};
async function voir(){let e;try{e=await(await fetch('/etat')).json()}catch{$('etat').hidden=false;$('lier').hidden=true;$('l1').className='ligne';$('t1').textContent="Le programme Régie Live est fermé. Ouvrez-le de nouveau.";$('l2').hidden=true;$('aide').hidden=true;return}
if(premier){$('adresse').value=e.adresse;premier=false}
const f=!e.lie||forcer;$('lier').hidden=!f;$('etat').hidden=f;$('annuler').hidden=!e.lie;$('l2').hidden=false;
$('l1').className='ligne'+(e.liaison==='connecte'?' ok':'');$('t1').textContent=e.liaison==='connecte'?'Relié à Régie Live':'Connexion à Régie Live en cours…';
$('l2').className='ligne'+(e.vmix==='ok'?' ok':'');$('t2').textContent=e.vmix==='ok'?'vMix répond':e.vmix==='acces'?"vMix refuse l'accès":'vMix ne répond pas';
$('aide').hidden=e.vmix==='ok';$('aide').textContent=e.vmix==='acces'?'Dans vMix : Settings, puis Web Controller. Cochez « Allow software on this computer access without login ».':'Ouvrez vMix sur cet ordinateur. Vérifiez aussi que Web Controller est activé dans Settings, avec le port '+e.port+'.';
$('live').hidden=!e.enCours;$('autre').hidden=e.enCours;$('lauto').hidden=e.auto===null;$('auto').checked=!!e.auto}
$('lier').onsubmit=async(ev)=>{ev.preventDefault();$('b').disabled=true;$('erreur').hidden=true;try{await poster('/lier',{adresse:$('adresse').value,code:$('code').value});$('code').value='';forcer=false;await voir()}catch(x){$('erreur').textContent=x.message;$('erreur').hidden=false}$('b').disabled=false};
$('autre').onclick=()=>{forcer=true;voir()};$('annuler').onclick=()=>{forcer=false;voir()};$('auto').onchange=()=>poster('/auto',{oui:$('auto').checked}).catch(()=>{}).then(voir);voir();setInterval(voir,2000)
</script></body></html>`;
