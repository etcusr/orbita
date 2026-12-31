/* The orbit editor and the drawing share a pinhole projection. The plane
   is tilted before projection. Both offsets then have the same perspective
   divisor, which cancels out when a pointer is converted back to a turn. */
(function(root){
  'use strict';
  const {sin,cos,hypot,min,max,sqrt,PI}=Math;
  const tau=2*PI;
  const clamp=x=>min(1,max(0,x));
  function point(o,a) {
    const u=cos(a*tau),v=sin(a*tau),k=1/(1-o.k*v);
    return {x:o.x+o.rx*u*k,y:o.y+(o.ry*v-o.slope*u)*k};
  }
  function turn(o,x,y) {
    const u=(x-o.x)/o.rx,v=(y-o.y+o.slope*u)/o.ry;
    const a=Math.atan2(v,u)/tau;
    return a<0?a+1:a;
  }
  // Exact tangent of a perspective-projected orbit.
  function tangent(o,a) {
    const u=cos(a*tau),v=sin(a*tau),d=1-o.k*v,m=1/(d*d);
    return {x:o.rx*(o.k-v)*m,y:(o.ry*u-o.slope*(o.k-v))*m};
  }
  // In screen space this conic is an ellipse displaced from the star.
  // Its two oblique axes can be drawn with just four cubic segments.
  function ellipse(o) {
    const r=1/sqrt(1-o.k*o.k);
    return {x:o.x,y:o.y+o.ry*o.k*r*r,rx:o.rx*r,ry:o.ry*r*r,slope:o.slope*r};
  }
  function path(o){
    const e=ellipse(o),shape=new Path2D(),k=.5522847498307936;
    const {x,y,rx:a,ry:b,slope:s}=e;
    shape.moveTo(x+a,y-s);
    shape.bezierCurveTo(x+a,y-s+b*k, x+a*k,y+b-s*k, x,y+b);
    shape.bezierCurveTo(x-a*k,y+b+s*k, x-a,y+s+b*k, x-a,y+s);
    shape.bezierCurveTo(x-a,y+s-b*k, x-a*k,y-b+s*k, x,y-b);
    shape.bezierCurveTo(x+a*k,y-b-s*k, x+a,y-s-b*k, x+a,y-s);
    shape.closePath();
    return shape;
  }
  function camera(time,motion,elevation) {
    const ride=1-elevation;
    const a=motion?.183*time:0;
    return {
      drift:ride*sin(a*.86),
      rise:ride*sin(a*1.17),
      lean:ride*sin(a*.92-.16),
      dolly:ride*sin(a*1.52-.82),
      phase:motion?time:0,
      ride
    };
  }
  // Reserve the visible top and bottom independently. Near planets can
  // approach the viewer while their far limb still clears the title.
  function tracks({w,h,count,padding,elevation,narrow,pose}) {
    const {drift,rise,lean,dolly}=pose;
    const tilt=1-elevation;
    const k=tilt*.242+dolly*.049;
    const portrait=clamp((h/w-.78)/.71);
    const cx=w*(.5+.037*drift);
    const cy=h*(.5-.063*tilt+.027*rise);
    const safeTop=max(h*.32,cy-padding),safeBottom=max(h*.34,h-cy-padding);
    const flatH=min(w*(.426+.176*portrait),safeTop*(1+.69*k),safeBottom*(1-.79*k));
    const flatW=min(w*(narrow?.408:.427),h*1.94);
    const overheadRadius=min(w*.417,h*.417);
    const height=flatH*(.943-.077*rise+.075*dolly)*tilt+overheadRadius*elevation;
    const width=flatW*(.992+.067*dolly)*tilt+overheadRadius*elevation;
    const slope=min(width*(.249+.74*portrait),height*.68)*tilt+height*.222*lean;
    const ry=sqrt(max(height*height*.24,height*height-slope*slope));
    const first=max(.228,.34-.014*count);
    const orbits=[];
    for(let i=0;i<count;i++){
      let f=count===1?.65:first+(1-first)*Math.pow(i/(count-1),1.08);
      if(count===2)f=[.45,.9][i];
      const pitch=tilt*(1-f)*.184*sin(1.7*i+.6);
      const n=k*f;
      orbits.push({
        x:cx,y:cy,rx:width*f*sqrt(1-n*n),ry:ry*f*(1+pitch*.45),
        slope:(slope+height*pitch)*f,k:n
      });
    }
    // Measure the exact projected extrema (including shear and the
    // perspective offset) before scaling the plane to the safe rectangle.
    const edge=ellipse(orbits[count-1]);
    const extent=hypot(edge.ry,edge.slope),dy=edge.y-cy;
    const sx=min(1,(min(cx,w-cx)-min(padding,w*.075))/edge.rx);
    const sy=min(1,safeTop/(extent-dy),safeBottom/(extent+dy));
    for(const o of orbits){o.rx*=sx;o.ry*=sy;o.slope*=sy;}
    return {cx,cy,width:width*sx,height:height*sy,first,orbits};
  }
  const api={point,turn,tangent,ellipse,path,camera,tracks};
  root.OrbitaTrajectory=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
