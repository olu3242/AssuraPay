import {analytics,errorResponse,authorizedContextForRoute} from '../../../../../../lib/trust-app';export async function POST(r:Request, props:{params: Promise<{id:string}>}) {
  const params = await props.params;
  try{const b=await r.json();return Response.json(await analytics.aiDecisionSupport.decideRecommendation(await authorizedContextForRoute(r),{id:params.id,decision:b.decision}))}catch(e){return errorResponse(e)}
}
