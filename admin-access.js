'use strict';
const PAGES=Object.freeze(['seo','favicon','arrange','reviews','operations','consultation','leads','profileRequests','analytics','profilePdfs','links','peopleOwner','deskOwner','socialOwner']);
function pagesFor(user){
 if(!user)return [];
 if(user.role==='owner')return [...PAGES];
 if(user.page_access==null)return PAGES.filter(p=>!['peopleOwner','deskOwner','socialOwner'].includes(p)); // Preserve legacy administrator access until edited.
 return Array.isArray(user.page_access)?PAGES.filter(p=>user.page_access.includes(p)):[];
}
function publicUser(user){return {id:user.id,email:user.email,name:user.display_name,role:user.role,pages:pagesFor(user)}}
function validPages(pages){return Array.isArray(pages)&&pages.length<=PAGES.length&&new Set(pages).size===pages.length&&pages.every(p=>PAGES.includes(p))}
function allowed(user,method,path){
 if(!user)return false;
 if(user.role==='owner')return true;
 const p=path.toLowerCase().replace(/\/+$/,'');
 const pages=pagesFor(user),has=k=>pages.includes(k);
 if(p==='/api/admin/navigation')return method==='GET'||method==='HEAD'||(method==='PUT'&&has('arrange'));
 if(p==='/api/admin/dashboard')return has('leads');
 if(/^\/api\/admin\/admins(?:\/|$)/.test(p))return false;
 if(/^\/api\/admin\/products\/social(?:\/|$)/.test(p))return has('socialOwner');
 if(/^\/api\/admin\/products\/desk(?:\/|$)/.test(p))return has('deskOwner');
 if(/^\/api\/admin\/products\/people(?:\/|$)/.test(p))return has('peopleOwner');
 if(p==='/api/admin/analytics/search-console'||p==='/api/admin/seo/search-console')return has('analytics');
 if(/^\/api\/admin\/seo\/favicon(?:\/|$)/.test(p))return has('favicon');
 if(/^\/api\/admin\/seo(?:\/|$)/.test(p))return has('seo');
 if(/^\/api\/admin\/content\/(reviews|operations|consultation)(?:\/|$)/.test(p))return has(p.split('/')[4]);
 if(/^\/api\/admin\/leads(?:\/|$)/.test(p))return has('leads');
 if(p==='/api/admin/client-interaction/profile-downloads')return ['GET','HEAD'].includes(method)&&has('profileRequests');
 if(p==='/api/admin/profile-download-requests'||p==='/api/admin/analytics')return has('analytics');
 if(/^\/api\/admin\/profile-downloads(?:\/|$)/.test(p))return has('profilePdfs');
 if(/^\/api\/admin\/links(?:\/|$)/.test(p))return has('links');
 return false;
}
module.exports={PAGES,pagesFor,publicUser,validPages,allowed};
