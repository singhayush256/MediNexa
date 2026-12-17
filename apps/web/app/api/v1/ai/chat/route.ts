import { NextRequest, NextResponse } from 'next/server';

function generateSafeUnavailableResponse(message: string): {
  answer: string;
  sources: string[];
  providerUnavailable: boolean;
} {
  const p = (message || '').toLowerCase();
  const isUrgent =
    p.includes('chest pain') ||
    p.includes('breath') ||
    p.includes('unconscious') ||
    p.includes('bleeding') ||
    p.includes('stroke') ||
    p.includes('seizure') ||
    p.includes('emergency');

  const emergencyNote = isUrgent
    ? '\n\n**Urgent Safety Notice:** If you are experiencing a medical emergency, please visit the nearest emergency department immediately or dial **108 / 112**.'
    : '';

  return {
    answer:
      'MediNexa AI Assistant is currently unavailable because no live AI backend/provider responded. For verified doctor availability, prescriptions, or clinical guidance, please use the Appointments or Medical Records sections or consult a qualified healthcare professional.' +
      emergencyNote,
    sources: ['MediNexa Service Status Notice'],
    providerUnavailable: true,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!message || message.length > 2000) {
      return NextResponse.json(
        { error: 'Please provide a valid question between 1 and 2000 characters.' },
        { status: 400 },
      );
    }

    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1').replace(/\/$/, '');
    const authHeader = req.headers.get('authorization');
    const cookieHeader = req.headers.get('cookie');

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      const upstream = await fetch(`${apiUrl}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: JSON.stringify({
          message,
          sessionId: typeof body?.sessionId === 'string' ? body.sessionId : undefined,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (upstream.ok) {
        const data = await upstream.json();
        return NextResponse.json(data, { status: 200 });
      }
    } catch {
      // Upstream unavailable — fail closed with safe notice (never fabricate doctors, clinics, or dosages)
    }

    const safeNotice = generateSafeUnavailableResponse(message);
    return NextResponse.json(safeNotice, { status: 503 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to process AI request at this time.' },
      { status: 500 },
    );
  }
}
