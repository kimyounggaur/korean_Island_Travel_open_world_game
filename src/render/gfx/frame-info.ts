export interface FrameInfo {calls:number;triangles:number}
export class FrameInfoMeter {
 private value:FrameInfo={calls:0,triangles:0};
 begin(info:{reset():void;autoReset:boolean}){info.autoReset=false;info.reset();}
 end(info:{render:FrameInfo}){this.value={calls:info.render.calls,triangles:info.render.triangles};}
 read(){return {...this.value};}
}
