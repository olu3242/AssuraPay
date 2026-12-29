/** The hosted provider owns email verification. Legacy local tokens do not authorize sign-in. */
export async function POST() {
  return Response.json(
    { error: 'Confirm your email using the link delivered by Supabase.' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}
