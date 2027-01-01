async () => {
  // IDs keep their order and artwork in both translated editions.
  const R=OrbitaRadio,tracks=[...R.night,...R.classics,...R.album,...R.windows,...R.sketches];
  const ids=tracks.map(t=>t.id);
  const c=document.createElement('canvas'), stamp=document.createElement('canvas');
  stamp.width=stamp.height=192;
  c.width=5*192;
  c.height=192*Math.ceil(ids.length/5);
  const b=c.getContext('2d',{alpha:false});
  for(const [i,t] of tracks.entries()){
    OrbitaCovers.draw(stamp,t.score,false);
    b.drawImage(stamp,i%5*192,Math.floor(i/5)*192);
  }
  const link=URL.createObjectURL(await new Promise(ok=>c.toBlob(ok,'image/webp',.81)));
  Object.assign(document.createElement('a'),{href:link,download:'sleeves.webp'}).click();
  return ids;
}
