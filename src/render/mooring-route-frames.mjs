// Standalone reference frames matching Three.js Euler 'XYZ'.
export function rigidBoat(site,side,height,time=0,calm=false) {
  const sy=Math.sin(site.h+Math.PI),cy=Math.cos(site.h+Math.PI);
  const x=calm?0:Math.sin(time*.9)*.02,z=calm?0:Math.sin(time*1.1)*.025;
  const a=Math.cos(x),b=Math.sin(x),e=Math.cos(z),f=Math.sin(z);
  // Rx * Ry * Rz. Three.js uses column-major matrices.
  return [cy*e, a*f+b*sy*e, b*f-a*sy*e,0,
    -cy*f,a*e-b*sy*f,b*e+a*sy*f,0,
    sy,-b*cy,a*cy,0,
    site.root.x+(site.len-3)*site.forward.x+side*3.4*site.right.x,
    height+(calm?0:Math.sin(time*1.3)*.06),
    site.root.z+(site.len-3)*site.forward.z+side*3.4*site.right.z,1];
}
export const sites=[
 {id:'ijak-pier',len:30,h:-3.0368728984701336,root:{x:-377.3179269490148,z:-272.6678284305241}},
 {id:'soijak-pier',len:22.5,h:2.478367537831948,root:{x:-631.3238084025863,z:-304.11512097807565}},
 {id:'seungbong-pier',len:37.5,h:-1.919862177193762,root:{x:0,z:-204}},
].map(p=>({...p,forward:{x:Math.sin(p.h),z:Math.cos(p.h)},right:{x:-Math.cos(p.h),z:Math.sin(p.h)}}));
