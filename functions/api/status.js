// Cloudflare Pages Function: GET /api/status
// Tells the page whether AI review is available. Never returns the webhook URL or token.
import {publicConfig,jsonResponse} from '../../docker/proxy-core.mjs';
export const onRequestGet=({env})=>jsonResponse(200,{gradingEnabled:!!publicConfig(env)});
export const onRequest=()=>jsonResponse(405,{error:'Method not allowed'},{Allow:'GET'});
