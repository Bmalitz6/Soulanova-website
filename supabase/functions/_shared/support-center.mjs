export const categories = ['login','billing','soulgolf','watch','soulwalk','soulfuel','soulsafe','workouts','other'];
export const statuses = ['open','in_progress','resolved'];
export const maxAttachmentBytes = 786432;
export const maxRequestBytes = 3_300_000;
export const supportEmail = 'support@soulanova.com';

export function supportError(status,code){return Object.assign(new Error(code),{status,code});}
export function isSupportUuid(value){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);}
export function supportText(value,min,max){
 const text=typeof value==='string'?value.trim():'';
 if(text.length<min||text.length>max||text.includes('\u0000'))throw supportError(400,'SUPPORT_INVALID');
 return text;
}
export function supportAddress(value){
 const address=supportText(value,3,254).toLowerCase();
 if(!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(address))throw supportError(400,'SUPPORT_EMAIL_INVALID');
 return address;
}
function optionalBuild(value){
 if(value===undefined||value===null||value==='')return null;
 const text=supportText(value,1,32);
 if(!/^[A-Za-z0-9 ._+()-]+$/.test(text))throw supportError(400,'SUPPORT_INVALID');
 return text;
}
export function validateAttachments(value){
 if(!Array.isArray(value)||value.length>3)throw supportError(400,'SUPPORT_ATTACHMENT_INVALID');
 return value.map(image=>{
  if(!image||!['image/jpeg','image/png'].includes(image.mime)||typeof image.data!=='string'||image.data.length>Math.ceil(maxAttachmentBytes/3)*4||image.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(image.data))throw supportError(400,'SUPPORT_ATTACHMENT_INVALID');
  let raw;try{raw=atob(image.data);}catch{throw supportError(400,'SUPPORT_ATTACHMENT_INVALID');}
  const signature=image.mime==='image/jpeg'?'\xff\xd8\xff':'\x89PNG\r\n\x1a\n';
  if(raw.length>maxAttachmentBytes||!raw.startsWith(signature))throw supportError(400,'SUPPORT_ATTACHMENT_INVALID');
  return {mime:image.mime,data:image.data};
 });
}
export function submission(value,user){
 if(!value||!isSupportUuid(value.id)||!categories.includes(value.category)||!['website','ios','android'].includes(value.source)||value.website)throw supportError(400,'SUPPORT_INVALID');
 return {p_actor:user?.id??null,p_email:supportAddress(user?.email??value.email),p_id:value.id,p_category:value.category,
  p_subject:supportText(value.subject,1,120),p_description:supportText(value.description,10,4000),p_source:value.source,
  p_app_version:optionalBuild(value.appVersion),p_app_build:optionalBuild(value.appBuild),p_attachments:validateAttachments(value.attachments??[])};
}
export function supportMail(job){
 if(!job||!isSupportUuid(job.id)||!isSupportUuid(job.ticketId)||!/^SN-[0-9]{6,}$/.test(job.reference))throw supportError(503,'SUPPORT_MAIL_INVALID');
 const to=supportAddress(job.recipient),reference=job.reference;
 const adminLink='https://www.soulanova.com/member-manager/support?ticket='+encodeURIComponent(job.ticketId);
 const memberLink='https://www.soulanova.com/contact?ticket='+encodeURIComponent(job.ticketId);
 let subject,text;
 switch(job.kind){
  case 'acknowledgment':
   subject=`Soulanova support received your request (${reference})`;
   text=`Thank you for contacting Soulanova. We received your support request ${reference}. Our team will review it and respond.\n\nYou can check your requests at ${memberLink} or reply to this email with your reference.\n\nIf you did not submit a request, you may ignore this message.\n\nSoulanova Support`;break;
  case 'new_ticket':
  case 'member_reply':
   if(to!==supportEmail)throw supportError(503,'SUPPORT_MAIL_INVALID');
   subject=`${job.kind==='new_ticket'?'New support request':'New support reply'} (${reference})`;
   text=`A ${job.kind==='new_ticket'?'new request':'member reply'} is waiting in the Support Center.\n\n${reference}\n${adminLink}\n\nSign in as an administrator to read its details.`;break;
  case 'support_reply':
   subject=`Soulanova Support replied (${reference})`;
   text=`${supportText(job.body,1,4000)}\n\nReference ${reference}\n${memberLink}\n\nReply to this email if you need further help.\nSoulanova Support`;break;
  case 'resolved':
   subject=`Soulanova support request resolved (${reference})`;
   text=`Our team marked your request ${reference} as resolved. If you still need assistance, reply to this email or follow up at ${memberLink}.\n\nSoulanova Support`;break;
  default:throw supportError(503,'SUPPORT_MAIL_INVALID');
 }
 return {from:`Soulanova Support <${supportEmail}>`,replyTo:supportEmail,to,subject,text,messageId:`<support-${job.id}@soulanova.com>`};
}
