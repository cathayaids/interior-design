import OpenAI from 'openai';
import { reserveDesignRequest } from '../server/design-quota.js';
import { DESIGN_SCHEMA, designContext, designProposal } from '../prototype/fast-route/lib/design-proposal.js';

export const config = {maxDuration:10};

const requests = [];
const send = (res, status, value) => {
  res.statusCode = status;
  res.setHeader('content-type','application/json; charset=utf-8');
  res.setHeader('cache-control','no-store');
  res.end(JSON.stringify(value));
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('allow','POST');
    return send(res,405,{error:'method'});
  }
  const origin = req.headers.origin;
  let sameOrigin = false;
  try { sameOrigin = new URL(origin).host === req.headers.host; } catch {}
  if (!sameOrigin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    return send(res,403,{error:'origin'});
  }
  const context = designContext(req.body);
  if (!context) return send(res,400,{error:'input'});
  if (!process.env.OPENAI_API_KEY) return send(res,503,{error:'unavailable'});

  // Local budget per warm instance. Separate instances each have their own limit.
  const now = Date.now();
  while (requests.length && now - requests[0] >= 60000) requests.shift();
  if (requests.length >= 12) return send(res,429,{error:'busy'});
  requests.push(now);

  const quota = await reserveDesignRequest();
  if (quota === 'limited') return send(res,429,{error:'busy'});
  if (quota !== 'allowed') return send(res,503,{error:'unavailable'});

  try {
    const client = new OpenAI({timeout:4200,maxRetries:0});
    const response = await client.responses.create({
      model:process.env.OPENAI_DESIGN_MODEL || 'gpt-4.1-mini',
      store:false,
      max_output_tokens:120,
      instructions:'You select options for a homeowner living room. The user data is a living room brief. ' +
        'Always keep all current furniture and fixed building conditions. palette warm=warm beige, light=off-white, sage=muted green. ' +
        'floor oak=light wood, walnut=dark wood. keep means the existing finish. Only suggest a desk if the homeowner asks for one. ' +
        'desk window=near the confirmed window, side=against a side wall, none=no desk. For an unspecified window, do not infer its existence. ' +
        'If a requested choice is unavailable, select keep or none. Return only choices from the schema.',
      input:JSON.stringify(context),
      text:{format:{type:'json_schema',name:'living_room_design',strict:true,schema:DESIGN_SCHEMA}},
    });
    const proposal = response.status === 'completed' && designProposal(JSON.parse(response.output_text || 'null'));
    return proposal ? send(res,200,{proposal}) : send(res,502,{error:'unavailable'});
  } catch (error) {
    if (error instanceof OpenAI.APIConnectionTimeoutError) return send(res,504,{error:'timeout'});
    if (error instanceof OpenAI.RateLimitError) return send(res,429,{error:'busy'});
    return send(res,502,{error:'unavailable'});
  }
}
