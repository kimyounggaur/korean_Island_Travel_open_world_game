import * as THREE from 'three';

export type WorkshopEquipmentMode = 'display' | 'wheel' | 'slab' | 'kiln';
export interface WorkshopEquipment {
  root: THREE.Group;
  turntable?: THREE.Group;
  setFiringProgress?: (progress: number) => void;
}
/** Original, miniature game props. The pot's base is always local y = 0;
 * this is a stylised illustration, not a real kiln or operating instruction. */
export function createWorkshopEquipment(mode: Exclude<WorkshopEquipmentMode, 'display'>): WorkshopEquipment {
  const root = new THREE.Group();
  root.name = `Workshop-${mode}`;
  const mat = (color: string, roughness = .85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const wood = mat('#98764e'), iron = mat('#557369', .66, .15), clay = mat('#bb8061');
  const add = (parent: THREE.Group, geom: THREE.BufferGeometry, material: THREE.Material, name: string, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geom, material);mesh.name = name;mesh.position.set(x, y, z);parent.add(mesh);return mesh;
  };
  const box = (parent: THREE.Group, name: string, w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => add(parent, new THREE.BoxGeometry(w,h,d),material,name,x,y,z);
  const disk = (parent: THREE.Group, name: string, r: number, height: number, x: number, y: number, z: number, material: THREE.Material) => add(parent,new THREE.CylinderGeometry(r,r,height,48),material,name,x,y,z);
  if (mode === 'wheel' || mode === 'slab') {
    box(root,'WoodenCabinet',.39,.13,.36,0,-.145,0,wood);
    for (const x of [-.155,.155]) for (const z of [-.14,.14]) box(root,'Foot',.045,.075,.045,x,-.235,z,iron);
    box(root,'Worktop',.45,.028,.42,0,-.07,0,wood);
    if (mode === 'wheel') {
      const tray = disk(root,'SplashTray',.216,.027,0,-.046,0,iron);
      tray.scale.z = .96;
      const lip = add(root,new THREE.TorusGeometry(.202,.007,8,56),iron,'SplashTrayLip',0,-.031,0);lip.rotation.x = Math.PI / 2;
      const turntable = new THREE.Group();turntable.name = 'Turntable';root.add(turntable);
      disk(turntable,'ClayBat',.157,.028,0,-.014,0,clay);
      const ringMaterial = mat('#80553d');
      for(let i=1;i<=3;i++){
        const ring=add(turntable,new THREE.TorusGeometry(.045*i,.0012,4,40),ringMaterial,'BatRing',0,.0003,0);ring.rotation.x=Math.PI/2;
      }
      box(turntable,'RotationMark',.009,.002,.036,.115,.001,0,ringMaterial).rotation.y=Math.PI/2;
      box(root,'WheelPedal',.076,.022,.095,.19,-.225,.15,iron).rotation.x=.2;
      return {root,turntable};
    }
    box(root,'SlabBoard',.354,.025,.354,0,-.0125,0,clay);
    box(root,'SlabRuler',.03,.011,.28,-.202,-.048,0,iron);
    return {root};
  }
  const shell=mat('#a5735c'), rim=mat('#755448'), hearth=mat('#594b46');
  const glow=new THREE.MeshStandardMaterial({color:'#765040',roughness:.92,emissive:'#ff8844',emissiveIntensity:0});
  box(root,'KilnBack',.49,.48,.055,0,.207,-.205,shell);
  box(root,'KilnInterior',.38,.385,.015,0,.185,-.17,glow);
  for (const x of [-.225,.225]) box(root,'KilnWall',.067,.48,.42,x,.207,-.01,shell);
  box(root,'KilnBase',.52,.075,.46,0,-.081,0,rim);
  box(root,'Hearth',.4,.043,.4,0,-.023,0,hearth);
  box(root,'KilnCrown',.52,.067,.46,0,.478,-.008,shell);
  box(root,'KilnLintel',.49,.042,.066,0,.409,.182,rim);
  for (const x of [-.209,.209]) box(root,'KilnJamb',.026,.44,.025,x,.2,.221,rim);
  // Door remains safely out of the view of the preview chamber.
  const door = new THREE.Group();door.name='OpenKilnDoor';door.position.set(-.25,-.025,.195);door.rotation.y=Math.PI*.18;root.add(door);
  box(door,'DoorPanel',.37,.42,.035,-.185,.217,0,shell);
  box(door,'DoorBand',.34,.04,.05,-.185,.365,.013,rim);
  box(door,'DoorHandle',.1,.025,.042,-.29,.22,.035,iron);
  const sideDraft=add(root,new THREE.CylinderGeometry(.053,.064,.04,24),rim,'VentCap',.15,.53,-.14);
  sideDraft.scale.z=.85;
  return { root,setFiringProgress(progress) {
    const p=Number.isFinite(progress)?THREE.MathUtils.clamp(progress,0,1):0;
    glow.color.set('#765040').lerp(new THREE.Color('#d69057'),p);
    glow.emissiveIntensity=.7*p;
  }};
}
