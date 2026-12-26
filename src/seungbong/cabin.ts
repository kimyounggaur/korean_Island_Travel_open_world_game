/** Dedicated read-only Seungbong ship interior. Audio and safe-stationary
 * authority remain in the existing controller/session; no new memory schema. */
import type { Journal } from '../journal/journal';
import { displayedSoundCard,playableRecipe,type SoundCard,type SeungbongMemory } from './memory';
import { beachDrawing,describeCover,renderBasicCover,renderLinkedCover } from './cover';
import { loadPhoto,paintFace,photoSourceKey,renderFace,resolvePhotoSource } from '../soijak/postcard';
import type { FaceKey } from '../soijak/memory';
import { FOCUS_LABELS } from './listen';
import { mountSeungbongCabinScene,type CabinView } from '../render/seungbong-cabin';
import { SEUNGBONG_CABIN_T as T } from '../ui/texts';
import '../ui/seungbong-cabin.css';

function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',value=''):HTMLElementTagNameMap[K] {
  const n=document.createElement(tag);n.className=cls;n.textContent=value;return n;
}
function button(id:string,label:string,fn:()=>void,cls='sb-btn'):HTMLButtonElement {
  const b=el('button',cls,label);b.type='button';b.id=id;b.addEventListener('click',fn);return b;
}
export function cabinSource(journal:Journal,card:SoundCard){
  const cover=describeCover(card.cover,journal),memory=journal.seungbongMemory;
  const back:FaceKey|null=cover.kind==='soijak'?(cover.card.cover==='A'?'B':'A'):null;
  const backSource=cover.kind==='soijak'&&back?cover.card[back].source:null;
  // An actual original drawn face is valid. A removed pinned/slot photo is
  // not replaced with an invented back, and a changed original must be linked anew.
  const backPhoto=cover.kind==='soijak'&&backSource?resolvePhotoSource(backSource,cover.photos):null;
  const backExists=!!backSource&&(backSource.kind==='sketch'||!!backPhoto&&
    (backSource.kind!=='pinned'||backPhoto.displayTag===backSource.tag));
  const key=JSON.stringify([memory.generation,card.id,card.revision,cover.key,backSource,
    cover.kind==='soijak'&&backSource?photoSourceKey(backSource,cover.photos):null]);
  return {cover,back:backExists?back:null,key};
}
/** Never silently replace a missing/corrupt photo on the back with a sketch. */
async function renderCabinBack(source:ReturnType<typeof cabinSource>):Promise<HTMLCanvasElement|null>{
  if(source.cover.kind!=='soijak'||!source.back)return null;
  const {card,photos}=source.cover,key=source.back,face=card[key].source;
  if(face.kind==='sketch')return renderFace(card,key,photos,{width:512,bookmark:true});
  const photo=resolvePhotoSource(face,photos),image=await loadPhoto(photo);
  if(!image)return null;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=384;
  paintFace(canvas,card,key,image,{width:512,bookmark:true});return canvas;
}
interface Hooks {
  canOpen():boolean;
  onOpenChange(open:boolean):void;
  onPlay(card:SoundCard,reply:boolean):void;
  onStop():void;
}
export class SeungbongCabin {
  private dialog=el('dialog');
  private trigger:HTMLButtonElement;
  private closeBtn:HTMLButtonElement;
  private helmBtn:HTMLButtonElement;
  private deskBtn:HTMLButtonElement;
  private foldBtn:HTMLButtonElement;
  private speakerBtn:HTMLButtonElement;
  private playBtn:HTMLButtonElement;
  private ensembleBtn:HTMLButtonElement;
  private stopBtn:HTMLButtonElement;
  private modelBox=el('div','sb-cabin-model');
  private fallback=el('div','sb-cabin-fallback');
  private fallbackPicture=el('figure');
  private coverPicture=el('figure','sb-cabin-cover');
  private shownName=el('p','sb-cabin-caption');
  private sourceNotice=el('p','sb-cabin-caption');
  private select=el('select');
  private radioNotice=el('p','sb-cabin-caption');
  private status=el('p');
  private progress=el('progress');
  private model:ReturnType<typeof mountSeungbongCabinScene>|null=null;
  private view:CabinView='helm';
  private opened=false;
  private front:HTMLCanvasElement|null=null;
  private back:HTMLCanvasElement|null=null;
  private playing=false;
  private epoch=0;
  private key='';
  private selected='';
  private signature='';
  private displayed:SoundCard|null=null;
  private memory:SeungbongMemory|null=null;
  private returnFocus:HTMLElement|null=null;
  constructor(private journal:Journal,private hooks:Hooks){
    this.trigger=button('seungbong-cabin-open',T.open,()=>this.open(),'btn');
    this.trigger.hidden=true;
    document.querySelector('#acts')?.insertBefore(this.trigger,document.querySelector('#acts .actrow'));
    this.dialog.id='seungbong-cabin';
    this.dialog.setAttribute('aria-labelledby','seungbong-cabin-heading');
    const header=el('header','sb-cabin-head'),title=el('h2','',T.title);title.id='seungbong-cabin-heading';
    this.closeBtn=button('seungbong-cabin-close',T.close,()=>this.close(),'sb-btn sb-cabin-close');
    header.append(title,this.closeBtn);
    const body=el('div','sb-cabin-body'),left=el('div','sb-cabin-left'),controls=el('div','sb-cabin-controls');
    const viewbar=el('nav','sb-cabin-viewbar');
    this.helmBtn=button('seungbong-cabin-helm',T.helm,()=>this.changeView('helm'));
    this.deskBtn=button('seungbong-cabin-desk',T.desk,()=>this.changeView('desk'));
    viewbar.append(this.helmBtn,this.deskBtn);
    this.fallback.hidden=true;this.fallback.append(this.fallbackPicture,el('p','sb-cabin-caption',T.view3dUnavailable));
    this.coverPicture.setAttribute('aria-label',T.exhibition);
    left.append(viewbar,this.modelBox,this.fallback,this.coverPicture);
    const display=el('section');
    this.sourceNotice.id='seungbong-cabin-source';
    this.sourceNotice.setAttribute('role','status');
    this.foldBtn=button('seungbong-cabin-fold',T.openCover,()=>this.toggleFold());
    this.speakerBtn=button('seungbong-cabin-speaker',T.speaker,()=>{
      if(this.playing){this.hooks.onStop();return;}
      if(this.displayed&&playableRecipe(this.displayed.recipe))this.hooks.onPlay(this.displayed,false);
    },'sb-btn sb-primary');
    display.append(el('h3','',T.exhibition),this.shownName,this.sourceNotice,this.foldBtn,this.speakerBtn);
    const radio=el('section'),label=el('label','sb-cabin-caption',T.list);label.htmlFor='seungbong-cabin-select';
    this.select.id=label.htmlFor;
    this.select.addEventListener('change',()=>{this.hooks.onStop();this.selected=this.select.value;this.updateButtons();});
    const actions=el('div','sb-cabin-radio-actions');
    this.playBtn=button('seungbong-cabin-play',T.play,()=>this.playSelected(false),'sb-btn sb-primary');
    this.ensembleBtn=button('seungbong-cabin-ensemble',T.ensemble,()=>this.playSelected(true));
    this.stopBtn=button('seungbong-cabin-stop',T.stop,()=>this.hooks.onStop());
    actions.append(this.playBtn,this.ensembleBtn,this.stopBtn);
    const status=el('div','sb-cabin-status');this.status.setAttribute('role','status');
    this.progress.max=10;this.progress.value=0;this.progress.setAttribute('aria-label',T.progress);
    status.append(this.status,this.progress);
    radio.append(el('h3','',T.radio),label,this.select,this.radioNotice,actions,status);
    controls.append(display,radio);body.append(left,controls);this.dialog.append(header,body);
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close()});
    this.dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();this.close();}});
    this.dialog.addEventListener('close',()=>{if(this.model&&!this.dialog.open)this.finishClose();});
    document.body.append(this.dialog);
    this.changeView('helm');this.setPlaying(false);
  }
  productionState(){return this.model?.productionState()??null;}
  get isOpen(){return this.dialog.open;}
  get state(){return {open:this.isOpen,threeD:!!this.model?.available,view:this.view,unfolded:this.opened,hasBack:!!this.back,displayId:this.displayed?.id??null,playing:this.playing};}
  setAvailable(value:boolean){this.trigger.hidden=!value||this.isOpen;}
  private open(){
    if(this.isOpen||!this.hooks.canOpen())return;
    this.returnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    this.fallback.hidden=true;this.modelBox.hidden=false;
    this.dialog.showModal();this.hooks.onOpenChange(true);
    this.model=mountSeungbongCabinScene(this.modelBox,T.scene,()=>{
      this.fallback.hidden=false;this.modelBox.hidden=true;this.updateFallback();
    });
    this.key='';this.signature='';this.selected='';this.opened=false;this.changeView('helm');this.refresh();this.closeBtn.focus();
  }
  close(){
    if(!this.dialog.open)return;
    this.dialog.close();this.finishClose();
  }
  private finishClose(){
    this.epoch++;this.model?.dispose();this.model=null;this.key='';this.signature='';this.opened=false;
    this.front=null;this.back=null;this.fallbackPicture.replaceChildren();this.coverPicture.replaceChildren();this.hooks.onOpenChange(false);
    if(this.returnFocus?.isConnected&&!this.returnFocus.hidden)this.returnFocus.focus();
    this.returnFocus=null;
  }
  private changeView(view:CabinView){
    this.view=view;this.helmBtn.setAttribute('aria-pressed',String(view==='helm'));this.deskBtn.setAttribute('aria-pressed',String(view==='desk'));
    this.model?.setView(view);this.updateFallback();
  }
  private toggleFold(){
    if(!this.back)return;
    this.opened=!this.opened;
    if(this.opened)this.changeView('desk');
    this.model?.setFolded(this.opened);this.foldBtn.textContent=this.opened?T.foldCover:T.openCover;
    this.foldBtn.setAttribute('aria-pressed',String(this.opened));this.updateFallback();
  }
  private updateFallback(){
    const face=this.opened&&this.view==='desk'&&this.back?this.back:this.front;
    const target=this.fallback.hidden?this.coverPicture:this.fallbackPicture;
    this.coverPicture.hidden=!this.fallback.hidden||!this.displayed;
    (target===this.coverPicture?this.fallbackPicture:this.coverPicture).replaceChildren();
    target.replaceChildren(face??(this.displayed?beachDrawing():el('p','sb-cabin-caption',T.empty)));
  }
  private selectedCard(){return this.memory?.cards.find(c=>c.id===this.selected)??null;}
  private playSelected(reply:boolean){
    const c=this.selectedCard();if(c&&playableRecipe(c.recipe)&&(!reply||c.phase==='answered'))this.hooks.onPlay(c,reply);
  }
  private updateButtons(){
    const card=this.selectedCard(),canPlay=!!card&&playableRecipe(card.recipe);
    this.foldBtn.disabled=!this.back;
    this.foldBtn.textContent=this.opened?T.foldCover:T.openCover;
    this.foldBtn.setAttribute('aria-pressed',String(this.opened));this.foldBtn.title=this.back?'':T.backUnavailable;
    this.speakerBtn.disabled=!this.displayed||!playableRecipe(this.displayed.recipe);
    this.speakerBtn.textContent=this.playing?T.speakerStop:T.speaker;
    this.playBtn.disabled=!canPlay;this.ensembleBtn.disabled=!canPlay||card?.phase!=='answered';
    this.stopBtn.disabled=!this.playing;
    this.select.disabled=!this.memory?.cards.length;
    this.radioNotice.textContent=!card?T.noCards:!canPlay?T.unplayable:'';
  }
  refresh():void {
    if(!this.isOpen)return;
    const memory=this.journal.seungbongMemory;
    this.memory=memory;this.displayed=displayedSoundCard(memory);
    const signature=JSON.stringify([memory.generation,memory.cards.map(c=>[c.id,c.revision,c.soundRevision])]);
    if(signature!==this.signature){
      this.signature=signature;
      if(!memory.cards.some(c=>c.id===this.selected))this.selected=this.displayed?.id??memory.activeCardId??memory.cards[0]?.id??'';
      this.select.replaceChildren(...memory.cards.map((card,i)=>{
        const o=el('option','',T.cardLabel(i+1,card.recipe?FOCUS_LABELS[card.recipe.focus]:T.unplayable));o.value=card.id;return o;
      }));this.select.value=this.selected;
    }
    const card=this.displayed;
    this.shownName.textContent=card?(card.recipe?FOCUS_LABELS[card.recipe.focus]:T.unplayable):T.empty;
    const source=card?cabinSource(this.journal,card):null,key=source?.key??'none';
    this.updateButtons();
    if(this.key===key)return;
    this.key=key;const seq=++this.epoch;
    this.front=null;this.back=null;this.opened=false;this.model?.setFaces(null,null);this.updateFallback();this.updateButtons();
    this.sourceNotice.textContent=!card?'':source?.cover.kind==='missing'||source?.cover.kind==='changed'?T.sourceChanged:source?.back?T.sourceLoading:T.backUnavailable;
    if(!card)return;
    const back=source?renderCabinBack(source).catch(()=>null):Promise.resolve(null);
    void Promise.all([renderLinkedCover(card.cover,this.journal,512).catch(()=>null).then(c=>c??renderBasicCover(512)),back]).then(([front,reverse])=>{
      if(!this.isOpen||seq!==this.epoch||this.key!==key)return;
      const latest=displayedSoundCard(this.journal.seungbongMemory);
      if(!latest||cabinSource(this.journal,latest).key!==key)return;
      this.front=front;this.back=reverse;
      this.model?.setFaces(front,reverse);this.updateFallback();this.updateButtons();
      this.sourceNotice.textContent=source?.cover.kind==='missing'||source?.cover.kind==='changed'?T.sourceChanged:reverse?'':T.backUnavailable;
    }).catch(()=>{if(seq===this.epoch)this.sourceNotice.textContent=T.sourceChanged;});
  }
  setPlaying(active:boolean,label=''){
    const changed=this.playing!==active;this.playing=active;
    this.status.textContent=active?(label||T.nowPlaying):T.off;
    if(!active)this.progress.value=0;
    if(changed)this.model?.setPlaying(active);
    this.updateButtons();
  }
  setProgress(seconds:number){if(this.playing)this.progress.value=Math.max(0,Math.min(10,seconds));}
  setNotice(notice:string){this.radioNotice.textContent=notice;}
  dispose(){this.close();this.model?.dispose();this.dialog.remove();this.trigger.remove();}
}
