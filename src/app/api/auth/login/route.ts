import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SignJWT } from 'jose';
import * as bcrypt from 'bcryptjs';

const rawSecret = (
  process.env.SESSION_SECRET || 'phronesis-secure-jwt-secret-key-32chars-min'
).trim();
const SECRET_KEY = new TextEncoder().encode(rawSecret);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Username and password are required.' },
        { status: 400 }
      );
    }

    const cleanInput = String(username).trim();

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: cleanInput, mode: 'insensitive' } },
          { email: { equals: cleanInput, mode: 'insensitive' } },
          { student: { studentNumber: { equals: cleanInput, mode: 'insensitive' } } },
          { staff: { staffNumber: { equals: cleanInput, mode: 'insensitive' } } },
        ],
      },
      include: {
        staff: true,
        student: true,
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: 'Invalid credentials or inactive account.' },
        { status: 401 }
      );
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return NextResponse.json(
        { error: 'Invalid credentials.' },
        { status: 401 }
      );
    }

    const displayName = user.staff
      ? `${user.staff.firstName} ${user.staff.lastName}`
      : user.student
      ? `${user.student.firstName} ${user.student.lastName}`
      : user.username;

    const token = await new SignJWT({
      userId: user.id,
      username: user.username,
      role: user.role,
      name: displayName,
      staffId: user.staff?.id,
      studentId: user.student?.id,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(SECRET_KEY);

    const response = NextResponse.json({
      success: true,
      redirectUrl: '/portal',
    });

   const isHttps = request.url.startsWith('https://');

    response.cookies.set('session', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error('Login API error:', error);
    return NextResponse.json(
      { error: 'Internal server error during authentication.' },
      { status: 500 }
    );
  }
}