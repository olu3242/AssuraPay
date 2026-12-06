import { recordCollectionResponse } from '../../../../lib/record-route';
import {completion,errorResponse,authorizedContextForRoute} from '../../../../lib/trust-app';export async function POST(r:Request){try{return Response.json(await completion.certification.issue(await authorizedContextForRoute(r),await r.json()),{status:201})}catch(e){return errorResponse(e)}}

export async function GET(request: Request) { try { return await recordCollectionResponse(await authorizedContextForRoute(request), 'completion-certificates', request.url); } catch(error) { return errorResponse(error); } }
