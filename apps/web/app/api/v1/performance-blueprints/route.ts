import { recordCollectionResponse } from '../../../../lib/record-route';
import {blueprint,errorResponse,authorizedContextForRoute} from '../../../../lib/trust-app';export async function POST(r:Request){try{return Response.json(await blueprint.plan.draft(await authorizedContextForRoute(r),await r.json()),{status:201})}catch(e){return errorResponse(e)}}

export async function GET(request: Request) { try { return await recordCollectionResponse(await authorizedContextForRoute(request), 'performance-blueprints', request.url); } catch(error) { return errorResponse(error); } }
