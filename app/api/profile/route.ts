import { NextResponse } from 'next/server';
import { getUser, updateUser, getCategoryScores } from '@/lib/db';

export async function GET() {
  try {
    const user = getUser('default-user');
    const categoryScores = getCategoryScores('default-user');
    return NextResponse.json({ user, categoryScores });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    
    // Whitelist parameters to update
    const allowedUpdates = [
      'name',
      'morning_time',
      'evening_time',
      'timezone',
      'gemini_api_key',
      'google_oauth_token',
      'google_oauth_refresh_token',
      'time_offset_ms'
    ];

    const updates: any = {};
    for (const key of allowedUpdates) {
      if (body[key] !== undefined) {
        updates[key] = body[key];
      }
    }

    updateUser('default-user', updates);
    
    const updatedUser = getUser('default-user');
    const categoryScores = getCategoryScores('default-user');
    return NextResponse.json({ success: true, user: updatedUser, categoryScores });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
