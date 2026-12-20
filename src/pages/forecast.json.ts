import { forecast } from '../../scripts/forecast.mjs';

export async function GET() {
  return Response.json(await forecast());
}
