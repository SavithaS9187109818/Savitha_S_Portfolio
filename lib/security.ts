import crypto from 'node:crypto';
import type {
  ContactField,
  ContactSubmission,
  EducationItem,
  ExperienceItem,
  GalleryItem,
  PortfolioData,
  ProjectItem,
  SkillItem,
  StatItem,
} from './portfolioTypes.js';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function setNoStoreHeaders(res: { setHeader: (name: string, value: string) => void }): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function findDynamicKvToken(): string | undefined {
  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue;
    if (key.endsWith('_KV_REST_API_TOKEN') || key.endsWith('_REDIS_REST_TOKEN')) {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function getSigningKey(extraKeyMaterial?: string): Buffer {
  const rawSecret =
    process.env.SESSION_SECRET ||
    process.env.ADMIN_PASSCODE ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.UPSTASH_REST_API_TOKEN ||
    findDynamicKvToken() ||
    extraKeyMaterial ||
    EPHEMERAL_FALLBACK_SECRET;

  return crypto.createHash('sha256').update(`savitha-portfolio-session:${rawSecret}`).digest();
}

export function issueSessionToken(extraKeyMaterial?: string): { token: string; expiresAt: number } {
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp, nonce }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey(extraKeyMaterial)).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt: exp };
}

export function verifySessionToken(authHeader: string | undefined, extraKeyMaterial?: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(extraKeyMaterial))
    .update(payload)
    .digest('base64url');

  if (!timingSafeEqualString(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'admin') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeText(value: unknown, maxLen = 1000): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').slice(0, maxLen);
}

export function sanitizeImageSrc(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? fallback : trimmed.slice(0, 1000);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml|avif);base64,/i.test(trimmed)) {
    return trimmed.slice(0, 2_500_000);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function sanitizeLinkUrl(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 1000);
  if (!trimmed) return '';
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function sanitizeContactFields(list: unknown): ContactField[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list.slice(0, 20).map((item, idx) => ({
    id: sanitizeText(item?.id, 64) || `field-${idx + 1}`,
    label: sanitizeText(item?.label, 80),
    value: sanitizeText(item?.value, 200),
  }));
}

export function sanitizePortfolioInput(raw: unknown, current: PortfolioData): PortfolioData {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<PortfolioData>;
  const rawProfile = (input.profile && typeof input.profile === 'object'
    ? input.profile
    : {}) as Partial<PortfolioData['profile']>;
  const rawSocials = (rawProfile.socials && typeof rawProfile.socials === 'object'
    ? rawProfile.socials
    : {}) as Partial<PortfolioData['profile']['socials']>;

  const phones = sanitizeContactFields(rawProfile.phones);
  const emails = sanitizeContactFields(rawProfile.emails);
  const customFields = sanitizeContactFields(rawProfile.customFields);

  const experience: ExperienceItem[] = Array.isArray(input.experience)
    ? input.experience.slice(0, 24).map((item, idx) => ({
        id: sanitizeText(item?.id, 64) || `exp-${idx + 1}`,
        company: sanitizeText(item?.company, 160),
        role: sanitizeText(item?.role, 160),
        duration: sanitizeText(item?.duration, 80),
        description: sanitizeText(item?.description, 2000),
        skills: Array.isArray(item?.skills)
          ? item.skills.slice(0, 20).map((s) => sanitizeText(s, 60).trim()).filter(Boolean)
          : [],
      }))
    : current.experience;

  const projects: ProjectItem[] = Array.isArray(input.projects)
    ? input.projects.slice(0, 30).map((item, idx) => ({
        id: sanitizeText(item?.id, 64) || `proj-${idx + 1}`,
        title: sanitizeText(item?.title, 180),
        description: sanitizeText(item?.description, 2000),
        imageUrl: item?.imageUrl ? sanitizeImageSrc(item.imageUrl, '') : undefined,
        liveUrl: item?.liveUrl ? sanitizeLinkUrl(item.liveUrl, '') : '',
        githubUrl: item?.githubUrl ? sanitizeLinkUrl(item.githubUrl, '') : '',
        technologies: Array.isArray(item?.technologies)
          ? item.technologies.slice(0, 20).map((t) => sanitizeText(t, 60).trim()).filter(Boolean)
          : [],
      }))
    : current.projects;

  const skills: SkillItem[] = Array.isArray(input.skills)
    ? input.skills.slice(0, 60).map((item, idx) => ({
        id: sanitizeText(item?.id, 64) || `s-${idx + 1}`,
        name: sanitizeText(item?.name, 100),
        category: sanitizeText(item?.category, 60) || 'Frontend',
        level: Math.max(0, Math.min(100, Number(item?.level) || 0)),
      }))
    : current.skills;

  const education: EducationItem[] = Array.isArray(input.education)
    ? input.education.slice(0, 16).map((item, idx) => ({
        id: sanitizeText(item?.id, 64) || `edu-${idx + 1}`,
        institution: sanitizeText(item?.institution, 180),
        degree: sanitizeText(item?.degree, 180),
        duration: sanitizeText(item?.duration, 80),
        description: sanitizeText(item?.description, 1000),
      }))
    : current.education;

  const stats: StatItem[] = Array.isArray(input.stats)
    ? input.stats.slice(0, 12).map((item) => ({
        label: sanitizeText(item?.label, 120),
        val: sanitizeText(item?.val, 80),
      }))
    : current.stats;

  const gallery: GalleryItem[] = Array.isArray(input.gallery)
    ? input.gallery
        .slice(0, 40)
        .map((item, idx) => ({
          id: sanitizeText(item?.id, 64) || `gal-${idx + 1}`,
          url: sanitizeImageSrc(item?.url, ''),
          title: sanitizeText(item?.title, 160),
          caption: sanitizeText(item?.caption, 400),
          createdAt: sanitizeText(item?.createdAt, 64) || new Date().toISOString(),
        }))
        .filter((item) => Boolean(item.url))
    : current.gallery || [];

  const nextVersion = Math.max(1, (current.version || 1) + 1);

  return {
    version: nextVersion,
    updatedAt: new Date().toISOString(),
    profile: {
      name: sanitizeText(rawProfile.name, 120) || current.profile.name,
      title: sanitizeText(rawProfile.title, 200) || current.profile.title,
      bio: sanitizeText(rawProfile.bio, 4000),
      avatarUrl: sanitizeImageSrc(rawProfile.avatarUrl, current.profile.avatarUrl) || current.profile.avatarUrl,
      email: sanitizeText(rawProfile.email, 160),
      alternateEmail: sanitizeText(rawProfile.alternateEmail, 160),
      phone: sanitizeText(rawProfile.phone, 80),
      alternatePhone: sanitizeText(rawProfile.alternatePhone, 80),
      phones: phones ?? current.profile.phones,
      emails: emails ?? current.profile.emails,
      customFields: customFields ?? current.profile.customFields,
      location: sanitizeText(rawProfile.location, 120),
      availabilityText: sanitizeText(rawProfile.availabilityText, 240),
      heroHeadline: sanitizeText(rawProfile.heroHeadline, 300),
      heroSubtitle: sanitizeText(rawProfile.heroSubtitle, 600),
      socials: {
        github: sanitizeLinkUrl(rawSocials.github, ''),
        linkedin: sanitizeLinkUrl(rawSocials.linkedin, ''),
        twitter: sanitizeLinkUrl(rawSocials.twitter, ''),
        website: sanitizeLinkUrl(rawSocials.website, ''),
      },
    },
    experience,
    projects,
    skills,
    education,
    stats,
    gallery,
  };
}

export function sanitizeSubmissionInput(raw: unknown): ContactSubmission | null {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = sanitizeText(obj.name, 120).trim();
  const email = sanitizeText(obj.email, 160).trim();
  const subject = sanitizeText(obj.subject, 200).trim() || 'Portfolio Inquiry';
  const message = sanitizeText(obj.message, 4000).trim();
  if (!name || !email || !message) return null;
  const id = sanitizeText(obj.id, 80).trim() || `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  return {
    id,
    name,
    email,
    subject,
    message,
    createdAt: new Date().toISOString(),
  };
}

export function sanitizeSafeFilename(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const base = raw.split(/[/\\]/).pop() || '';
  return base.replace(/[^\w.\-() ]+/g, '_').trim().slice(0, 140);
}
