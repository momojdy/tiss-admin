import React,{useRef,useState} from 'react';
export default function EvidenceVideo({url}:{url:string}){
 const ref=useRef<HTMLVideoElement|null>(null),[playing,setPlaying]=useState(false),[progress,setProgress]=useState(0);
 const toggle=()=>{const v=ref.current;if(v){if(v.paused)void v.play().catch(()=>undefined);else v.pause();}};
 return React.createElement('div',{style:{background:'#17100f',borderRadius:8,overflow:'hidden',paddingBottom:4},onContextMenu:(e:React.MouseEvent)=>e.preventDefault()},
  React.createElement('video',{key:url,ref,src:url,playsInline:true,disablePictureInPicture:true,disableRemotePlayback:true,preload:'metadata',onPlay:()=>setPlaying(true),onPause:()=>setPlaying(false),onTimeUpdate:()=>{const v=ref.current;if(v&&Number.isFinite(v.duration)&&v.duration>0)setProgress(v.currentTime/v.duration*1000);},style:{display:'block',width:'100%',height:204,background:'#17100f'}}),
  React.createElement('div',{style:{display:'flex',alignItems:'center',padding:'4px 12px',gap:8}},
   React.createElement('button',{onClick:toggle,'aria-label':playing?'Pause':'Play',style:{width:36,height:30,color:'#fffbd4',background:'transparent',border:0,fontSize:18}},playing?'Ⅱ':'▶'),
   React.createElement('input',{type:'range',min:0,max:1000,step:1,value:progress,'aria-label':'Seek',onChange:(e:React.ChangeEvent<HTMLInputElement>)=>{const v=ref.current,n=Number(e.target.value);if(v&&Number.isFinite(v.duration)){v.currentTime=n/1000*v.duration;setProgress(n);}},style:{flex:1,accentColor:'#ff5b4a'}})));
}
