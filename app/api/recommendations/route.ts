import { NextResponse } from 'next/server';
import { getUser, getTasks, getCategoryScores } from '@/lib/db';
import { getRecommendations } from '@/lib/agent';

export async function GET() {
  try {
    const user = getUser('default-user');
    const allTasks = getTasks('default-user');
    const categoryScores = getCategoryScores('default-user');

    // Filter down to completed/carried tasks for historical relevance
    const relevantHistory = allTasks.filter(t => t.status === 'done' || t.carry_over_count > 0);

    const recommendationMd = await getRecommendations(
      relevantHistory,
      categoryScores,
      user.gemini_api_key || undefined
    );

    return NextResponse.json({ recommendations: recommendationMd });
  } catch (error: any) {
    console.error('Recommendations API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
