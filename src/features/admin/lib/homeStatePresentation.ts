/** Shared presentation states; not a source of commercial data or release permission. */
import type { ChannelEntryIdentity, ChannelResource } from './homeChannelContract';
export const HOME_STATE_COPY={
  pending:['Discover what’s next','channel_content_pending'],
  idle:['Explore at your own pace','home_state_idle_message'],
  initialLoading:['A little moment','home_state_loading_message'],
  empty:['Nothing here just yet','home_state_empty_message'],
  errorEmpty:['Something went wrong','home_state_error_message'],
  offline:['You’re offline','home_state_offline_message'],
  unavailable:['Not available here yet','home_state_unavailable_message'],
  permissionDenied:['Choose how to explore','home_state_permission_message'],
  ready:['',''],
  refreshing:['','home_state_refreshing_message'],
  loadingMore:['','home_state_more_message'],
  partial:['','home_state_partial_message'],
  errorWithData:['','home_state_error_data_message'],
  stale:['','home_state_stale_message'],
} as const;
export type HomeVisualState=keyof typeof HOME_STATE_COPY;
export const HOME_VISUAL_STATES=Object.keys(HOME_STATE_COPY) as HomeVisualState[];
export const HOME_STATE_DEFAULTS:Record<string,string>={
  channel_content_pending:'There’s more to discover. Explore Wantiss using the shortcuts above.',
  home_state_idle_message:'Explore the marketplace when you’re ready.',
  home_state_loading_message:'Getting your shopping experience ready.',
  home_state_empty_message:'There are no results in this channel right now. Explore another channel.',
  home_state_error_message:'We couldn’t load this content. Try again when you’re ready.',
  home_state_offline_message:'Reconnect to the internet to continue exploring.',
  home_state_unavailable_message:'This content is not available right now.',
  home_state_permission_message:'You can explore by choosing your shopping country manually.',
  home_state_refreshing_message:'Updating your results…',
  home_state_more_message:'Loading more…',
  home_state_partial_message:'Some content is temporarily unavailable.',
  home_state_error_data_message:'Some results couldn’t be updated.',
  home_state_stale_message:'Content needs to be updated before it can be shown.',
  home_state_retry:'Try again',
  home_discovery_schedule:'Schedule order',
  home_discovery_more:'Load more',
  home_discovery_refresh:'Refresh listings',
  home_state_choose_market:'Choose shopping country',
  home_state_explore:'Explore For you',
  home_neutral_featured:'Discover',
  home_neutral_flash:'Explore',
  home_neutral_teaser_caption:'Find something you love',
  home_neutral_voucher:'Wantiss',
  home_neutral_banner_text:'A world to explore',
  home_neutral_notice:'Explore the features above',
};
for(const [state,[title]] of Object.entries(HOME_STATE_COPY))if(title)HOME_STATE_DEFAULTS['home_state_'+state+'_title']=title;
export const HOME_STATE_FIELDS=Object.keys(HOME_STATE_DEFAULTS);
export const HOME_DECORATION_COLUMNS=[
  [{height:190,color:'#FCEFD9'},{height:250,color:'#F6E4E8'},{height:200,color:'#FCEFD9'}],
  [{height:250,color:'#F6E4E8'},{height:190,color:'#FCEFD9'},{height:240,color:'#F6E4E8'}],
] as const;
export type HomeStateContext=Readonly<{marketStatus?:'loading'|'ready'|'error';marketId?:string;offline?:boolean;presentationStatus?:'loading'|'ready'|'error'|'refreshing'}>;
export function selectHomeVisualState(resource:ChannelResource<ChannelEntryIdentity>,context:HomeStateContext={}):HomeVisualState{
  if(context.offline)return 'offline';
  if(context.marketStatus==='loading')return 'initialLoading';
  if(context.marketStatus==='error')return 'errorEmpty';
  if(context.marketStatus==='ready'&&!context.marketId)return 'unavailable';
  if(resource.status==='pending'&&context.presentationStatus==='loading')return 'initialLoading';
  if(resource.status==='pending'&&context.presentationStatus==='error')return 'errorEmpty';
  if('page' in resource && Date.parse(resource.page.validUntil)<=Date.now())return 'stale';
  return resource.status;
}
export function stateCopyKeys(state:HomeVisualState){const [title,message]=HOME_STATE_COPY[state];return {title:title?'home_state_'+state+'_title':undefined,message:message||undefined};}
export function canShowHomeResults(state:HomeVisualState){return ['ready','refreshing','loadingMore','partial','errorWithData'].includes(state);}
