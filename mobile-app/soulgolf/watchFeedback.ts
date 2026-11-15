import type {WatchDeliveryResult} from './watchDemo';
export function permittedWatchFeedback(result:WatchDeliveryResult){
 if(result.accepted)return'Watch acknowledged selected hole. Verify the physical display.';
 const messages:Record<string,string>={'watch-ack-timeout':'Watch acknowledgment timed out; receipt is uncertain. No automatic resend.', 'watch-activating':'Watch connection is activating.','watch-not-paired':'No paired Watch is available.','watch-app-missing':'Watch companion is not installed.','watch-unreachable':'Open SoulGolf on your Watch, then send the selected hole again.','watch-rejected':'Watch received but rejected the hole metadata.','message-delivery-failed':'Watch message delivery failed.','native-bridge-missing':'Watch bridge is unavailable in this build.','selection-unavailable':'Selected hole metadata is unavailable.','round-expired':'Course-data window expired; no Watch resend is permitted.','status-unavailable':'Watch connection status is unavailable.','member-or-lifecycle-changed':'Member or app state changed before delivery.'};
 return messages[result.reason??'']??'Watch acknowledgment unavailable; no provider retry was made.';
}
