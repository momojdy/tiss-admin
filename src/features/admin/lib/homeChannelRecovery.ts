import type { ChannelEntryIdentity, ChannelError, ChannelResource } from './homeChannelContract';
import { channelRemaining, type ChannelCacheEntry, type ChannelClock } from './homeChannelCache';

export function isChannelSecurityFailure(error:ChannelError){return ['AUTH_REQUIRED','FORBIDDEN','MARKET_UNAVAILABLE','CONTEXT_CHANGED','UPGRADE_REQUIRED'].includes(error.code);}
export function canRetryChannel(error:ChannelError){return error.retryable&&['RATE_LIMITED','TEMPORARY_FAILURE','UNAVAILABLE'].includes(error.code);}
export function retryDelayMs(error:ChannelError){return canRetryChannel(error)?(error.retryAfterSeconds??0)*1000:0;}
export function canRefreshChannel<E extends ChannelEntryIdentity>(resource:ChannelResource<E>){return ['ready','empty','partial'].includes(resource.status);}
export function retainChannelPage<E extends ChannelEntryIdentity>(entry:ChannelCacheEntry<E>|undefined,now?:ChannelClock){
  return entry&&entry.resource.page.entries.length>0&&channelRemaining(entry,now)>0?entry:undefined;
}
export function canRetainOnFailure(error:ChannelError){
  // A typed transient service failure or known timeout is safe to retain until expiry.
  // An unclassified transport error may conceal a permission failure; fail closed.
  return canRetryChannel(error)&&['RATE_LIMITED','TEMPORARY_FAILURE'].includes(error.code)&&error.requestId!=='client-channel-read';
}
