import * as THREE from 'three';
import {OrbitControls} from '../vendor/three/OrbitControls.js';
import registry from '../sourced-schedule/aircraft/registry.mjs';
import {aircraftAssetBaseURL} from '../sourced-schedule/aircraft/schedule-appearance.mjs';

export function catalogueMatch(req){
  if((!req.carrier&&!req.typeDigits)||req.flight||req.routes.size||req.temporal||req.direction||req.numbered)return null;
  for(const body of registry.bodies){
    const code=body.id.replace(/[^a-z0-9]/g,'').replace('max','');
    if(!body.model||(req.typeDigits&&!code.includes(req.typeDigits)))continue;
    const livery=body.model.appearances.find(a=>req.carrier?a.carrier===req.carrier:a.kind==='logo-free')??(!req.carrier&&body.model.appearances[0]);
    if(livery?.assets?.mid)return {body,livery};
  }
  return null;
}
export function createModelPreview(loader){
  let closeCurrent=()=>{},generation=0;
  function close(){generation++;closeCurrent();closeCurrent=()=>{}}
  return {close,async open({body,livery}){
    close();const id=generation;
    const {scene:model}=await loader.loadAsync(new URL(livery.assets.mid.url,aircraftAssetBaseURL).href);
    const disposeModel=()=>{const materials=new Set(),textures=new Set();model.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material||[]))materials.add(m)});for(const m of materials){for(const t of Object.values(m))if(t?.isTexture)textures.add(t);m.dispose()}for(const t of textures)t.dispose()};
    if(id!==generation){disposeModel();return}
    const panel=document.createElement('section');panel.className='hv-model';panel.setAttribute('aria-label','Catalogue aircraft');
    const title=document.createElement('strong'),caption=document.createElement('p'),back=document.createElement('button');
    title.textContent=body.name;caption.textContent=livery.label+' · catalogue model';back.textContent='Close aircraft preview';back.onclick=close;
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.domElement.setAttribute('aria-label',body.name+' · drag to rotate');
    panel.append(title,caption,renderer.domElement,back);document.getElementById('hamad-voice').append(panel);
    const scene=new THREE.Scene();scene.add(model,new THREE.HemisphereLight(0xffffff,0x7d8285,2.5));
    const light=new THREE.DirectionalLight(0xffffff,2.1);light.position.set(-1,3,2);scene.add(light);
    const box=new THREE.Box3().setFromObject(model),center=box.getCenter(new THREE.Vector3()),radius=box.getBoundingSphere(new THREE.Sphere()).radius;
    const camera=new THREE.PerspectiveCamera(37,1,.05,radius*18);camera.position.copy(center).add(new THREE.Vector3(.95,.54,1.2).multiplyScalar(radius*2.15));
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(center);controls.enablePan=false;controls.minDistance=radius*.85;controls.maxDistance=radius*6;controls.update();
    function draw(){const w=panel.clientWidth-24,h=renderer.domElement.clientHeight||200;if(w<1)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.render(scene,camera)}
    controls.addEventListener('change',draw);const observer=new ResizeObserver(draw);observer.observe(panel);draw();
    closeCurrent=()=>{observer.disconnect();controls.dispose();disposeModel();renderer.dispose();renderer.forceContextLoss();panel.remove()};
  }};
}
