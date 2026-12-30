// Ground pictures in tex/ (made by textures.py), or inline in window.TEX_DATA for the single-file build.
const Tex=(()=>{const api={},names=['grass_c','grass_n','dirt_c','dirt_n','rock_c','rock_n','snow_n','asphalt_n','mulch_c','mulch_n'];
const plain={c:'#4a4a3a',n:'#8080ff'};
// a flat colour stands in until the picture has loaded
api.ready=Promise.all(names.map(n=>{const c=document.createElement('canvas');c.width=c.height=4;const g=c.getContext('2d');g.fillStyle=n=='asphalt_n'?'#8080d0':plain[n.slice(-1)];g.fillRect(0,0,4,4);
 const t=api[n]=new THREE.Texture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;t.needsUpdate=true;const i=new Image();i.src=(window.TEX_DATA||{})[n+'.webp']||'tex/'+n+'.webp';
 return i.decode().then(()=>{t.dispose();t.image=i;t.needsUpdate=true}).catch(e=>console.warn('Picture '+n+' did not load',e))}));
return api})();
