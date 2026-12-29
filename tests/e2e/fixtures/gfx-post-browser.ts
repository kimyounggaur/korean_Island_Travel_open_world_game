// Browser-only Vite fixture for an isolated real WebGL context.
import * as THREE from 'three';
import { makePhotoOutput,PostChain } from '../../../src/render/gfx/post-chain';

export function exercisePost(forceByte=false){
  const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);renderer.setSize(80,64);
  renderer.info.autoReset=false;
  if(forceByte){
    const original=renderer.extensions.has.bind(renderer.extensions);
    renderer.extensions.has=(name)=>name==='EXT_color_buffer_float'||name==='EXT_color_buffer_half_float'?false:original(name);
  }
  const scene=new THREE.Scene();
  const cam=new THREE.PerspectiveCamera(60,80/64,.1,100);
  const plane=new THREE.PlaneGeometry(5,5);
  const material=new THREE.MeshBasicMaterial({color:0x6688bb});
  const mesh=new THREE.Mesh(plane,material);
  mesh.position.z=-2;scene.add(mesh);
  const gl=renderer.getContext();
  const read=()=>{
    const a=new Uint8Array(80*64*4);
    gl.readPixels(0,0,80,64,gl.RGBA,gl.UNSIGNED_BYTE,a);
    return a;
  };
  const center=(a:Uint8Array)=>Array.from(a.slice((32*80+40)*4,(32*80+40)*4+4));
  let post:PostChain|undefined;
  let photo:THREE.WebGLRenderTarget|undefined;
  try{
    renderer.setRenderTarget(null);renderer.render(scene,cam);
    const direct=center(read());
    post=new PostChain(renderer,'high');post.setSize(80,64);
    renderer.info.reset();
    renderer.setRenderTarget(post.target);renderer.render(scene,cam);
    post.finish();
    const counts={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
    renderer.setRenderTarget(null);
    const neutral=center(read());
    photo=makePhotoOutput(80,64);
    renderer.setRenderTarget(post.target);
    renderer.render(scene,cam);post.finish({output:photo,photo:true});
    const raw=new Uint8Array(80*64*4);renderer.readRenderTargetPixels(photo,0,0,80,64,raw);
    const photograph=center(raw);
    // Strong light and a 12-degree altitude within the visible camera field.
    material.color.setRGB(2,2,2);
    renderer.setRenderTarget(post.target);renderer.render(scene,cam);
    post.finish({rays:true,daylight:1,sun:new THREE.Vector3(0,.22,-1),camera:cam,grade:true});
    const lit={...post.last};
    post.finish({rays:true,daylight:1,sun:new THREE.Vector3(0,.22,1),camera:cam,reuse:true});
    const behind={...post.last};
    const hdr=post.hdr,samples=post.samples;
    renderer.setRenderTarget(null);
    post.setSize(33,19);
    const resized=[post.target.width,post.target.height];
    return {direct,neutral,photograph,counts,lit,behind,hdr,samples,resized,error:gl.getError()};
  }finally{
    photo?.dispose();post?.dispose();plane.dispose();material.dispose();renderer.dispose();
  }
}
