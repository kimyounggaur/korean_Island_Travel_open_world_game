/** Grow only with foreground, ordinary validated land play. No wall-clock,
 * tide-time or background catch-up; a write batches ten active seconds. */
export class MungapGrowthClock {
  private ms=0;
  private identity='';
  private eligible=false;
  reset():void {this.ms=0;this.eligible=false;this.identity='';}
  sample(dt:number,eligible:boolean,identity:string):void {
    if(identity!==this.identity){this.reset();this.identity=identity;}
    this.eligible=eligible;
    if(eligible&&Number.isFinite(dt)&&dt>0&&dt<=.25)this.ms+=dt*1000;
  }
  take(force=false):number {
    if(!force&&(!this.eligible||this.ms<10_000))return 0;
    const elapsed=Math.min(120_000,Math.floor(this.ms));this.ms-=elapsed;return elapsed;
  }
}
