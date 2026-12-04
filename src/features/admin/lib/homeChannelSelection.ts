/** Phase 2.1: UI identity and selection only, not a feed/data or release contract. */
export const HOME_CHANNELS = [
  {id:'favs',labelKey:'tab_favs',width:60},
  {id:'forYou',labelKey:'tab_for_you',width:65},
  {id:'flash',labelKey:'tab_flash',width:70},
  {id:'locals',labelKey:'tab_locals',width:60},
  {id:'newArrivals',labelKey:'tab_new_arrivals',width:80},
  {id:'live',labelKey:'tab_live',width:70},
  {id:'categories',labelKey:'categories_label',width:0},
] as const;
export type HomeChannelId = typeof HOME_CHANNELS[number]['id'];
export const DEFAULT_HOME_CHANNEL:HomeChannelId='forYou';
export type HomeChannelSelection=Readonly<{scope?:string;channel:HomeChannelId}>;
export function effectiveHomeChannel(selection:HomeChannelSelection,scope?:string):HomeChannelId{
  return selection.scope===scope?selection.channel:DEFAULT_HOME_CHANNEL;
}
export function selectHomeChannel(selection:HomeChannelSelection,scope:string|undefined,channel:unknown):HomeChannelSelection{
  if(!HOME_CHANNELS.some(item=>item.id===channel))return selection;
  if(selection.scope===scope&&selection.channel===channel)return selection;
  return {scope,channel:channel as HomeChannelId};
}
export function homeChannelLabelKey(channel:HomeChannelId):string{
  return HOME_CHANNELS.find(item=>item.id===channel)?.labelKey??'tab_for_you';
}
