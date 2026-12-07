import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  CheckCircle2,
  CodeXml,
  Download,
  ExternalLink,
  FolderGit2,
  Github,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Linkedin,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  Phone,
  Printer,
  Send,
  Share2,
  Twitter,
  User,
  X,
} from 'lucide-react';
import { DEFAULT_AVATAR_URL, DEFAULT_RESUME_URL } from '../defaultData';
import type { GalleryItem, PortfolioData, ProjectItem, UploadedFileMeta } from '../types';
import {
  buildTelHref,
  buildWhatsAppUrl,
  formatFieldLabel,
  getProfileCustomFields,
  getProfileEmails,
  getProfilePhones,
  sanitizeExternalUrl,
  triggerFileDownload,
} from '../utils/helpers';
import { isJsonResponse, saveCachedSubmission } from '../utils/storage';
import { ShareModal } from './ShareModal';
import { WhatsAppIcon } from './WhatsAppIcon';

type TabId = 'about' | 'cv' | 'projects' | 'gallery' | 'contact';

const TABS: { id: TabId; label: string; icon: typeof User }[] = [
  { id: 'about', label: 'About', icon: User },
  { id: 'cv', label: 'CV & Timelines', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: CodeXml },
  { id: 'gallery', label: 'Album Gallery', icon: ImageIcon },
  { id: 'contact', label: 'Get In Touch', icon: Mail },
];

interface PortfolioViewProps {
  data: PortfolioData;
  uploadedFiles: UploadedFileMeta[];
  onTriggerPrint: () => void;
  onNavigateToAdmin: () => void;
}

export function PortfolioView({
  data,
  uploadedFiles,
  onTriggerPrint,
  onNavigateToAdmin,
}: PortfolioViewProps) {
  const {
    profile,
    experience = [],
    projects = [],
    skills = [],
    education = [],
    stats = [],
  } = data;
  const gallery = data.gallery || [];
  const socials = profile.socials || {};

  const [activeTab, setActiveTab] = useState<TabId>('about');
  const [selectedPhoto, setSelectedPhoto] = useState<GalleryItem | null>(null);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<{
    name: string;
    email: string;
    subject: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedPhoto && !selectedProject && !confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPhoto(null);
        setSelectedProject(null);
        setConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPhoto, selectedProject, confirmOpen]);

  const phones = getProfilePhones(profile).filter((p) => p.value.trim() !== '');
  const emails = getProfileEmails(profile).filter((e) => e.value.trim() !== '');
  const customFields = getProfileCustomFields(profile).filter(
    (f) => f.label.trim() !== '' && f.value.trim() !== ''
  );

  const primaryPhone = phones[0]?.value || profile.phone || '+91-9187109818';
  const primaryEmail = emails[0]?.value || profile.email;
  const whatsappHref = buildWhatsAppUrl(primaryPhone, profile.name);
  const activeCv = uploadedFiles.find((f) => f.filename.toLowerCase().endsWith('.pdf'));

  const handleDownloadCv = () => {
    if (activeCv?.url) {
      triggerFileDownload(activeCv.url, activeCv.filename);
    } else {
      triggerFileDownload(DEFAULT_RESUME_URL, 'Resume_Savitha_S.pdf');
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setFormError('Please fill in your name, email address, and message.');
      return;
    }
    setFormError('');
    setSubmitting(true);

    const payload = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      email: email.trim(),
      subject: subject.trim() || 'Portfolio Inquiry',
      message: message.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      await saveCachedSubmission(payload);
      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.status >= 400 && isJsonResponse(res)) {
          const errJson = (await res.json()) as { error?: string };
          throw new Error(errJson.error || 'Failed to send message.');
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('required')) {
          throw err;
        }
      }

      setLastSubmitted({
        name: payload.name,
        email: payload.email,
        subject: payload.subject,
        message: payload.message,
      });
      setConfirmOpen(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  const skillCategories = Array.from(
    new Set(['Frontend', 'Backend', 'Tools', 'Soft Skills', ...skills.map((s) => s.category || 'General')])
  );

  const displayedStats =
    stats && stats.length > 0
      ? stats
      : [
          { label: 'Experience', val: '8+ Years' },
          { label: 'Completed Projects', val: `${projects.length}+ Assets` },
          {
            label: 'Core Tech Stack',
            val: `${skills.filter((s) => s.category !== 'Soft Skills').length} Tools`,
          },
          { label: 'Interview Response', val: '< 24 Hours' },
        ];

  return (
    <div className="relative z-10 min-h-screen w-full overflow-x-hidden px-3 pt-4 pb-24 sm:px-6 sm:pt-6 md:px-8 md:pt-8">
      <div className="mx-auto w-full max-w-6xl space-y-6 sm:space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0c0c0e]/70 px-4 py-3.5 backdrop-blur-md sm:px-5 sm:py-4 lg:flex-nowrap lg:gap-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('about');
            }}
            className="text-lg font-extrabold tracking-tight text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-400 rounded sm:text-xl"
          >
            {profile.name}
          </a>

          <nav
            aria-label="Primary sections"
            className="order-3 flex w-full items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 lg:order-2 lg:w-auto lg:pt-0"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:px-3.5 ${
                    isActive
                      ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 font-semibold'
                      : 'border border-transparent bg-white/[0.03] text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="order-2 flex items-center gap-2 shrink-0 lg:order-3">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-teal-500/40 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3.5"
            >
              <Share2 className="h-3.5 w-3.5 text-teal-400" />
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={onNavigateToAdmin}
              title="Open Admin Login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-indigo-500/20 sm:px-3.5"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Admin Login</span>
            </button>
          </div>
        </header>

        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0e]/70 p-5 sm:p-6 md:p-8 backdrop-blur-md">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl"
          />
          <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-xs font-mono font-medium text-indigo-400 tracking-wide">
                {profile.availabilityText || 'Actively Seeking Opportunities'} · {profile.location}
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-100 leading-tight sm:text-3xl md:text-4xl [text-wrap:balance]">
                {profile.heroHeadline || 'Designing Scalable Architectures for Web Ecosystems.'}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                {profile.heroSubtitle ||
                  'I structure high-performance web products, interactive layouts, and solid APIs. Check out my timeline resume or reach out to arrange an interview.'}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-mono text-slate-300">
                {phones[0] && (
                  <a
                    href={buildTelHref(phones[0].value)}
                    title={formatFieldLabel(phones[0].label, 0)}
                    className="inline-flex items-center gap-1.5 tabular-nums font-semibold text-slate-100 hover:text-indigo-200 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <span className="text-indigo-300">{formatFieldLabel(phones[0].label, 0)}:</span>
                    <span>{phones[0].value.trim()}</span>
                  </a>
                )}

                {emails[0] && (
                  <a
                    href={`mailto:${emails[0].value.trim()}`}
                    title={formatFieldLabel(emails[0].label, 0)}
                    className="inline-flex items-center gap-1.5 break-all font-semibold text-slate-100 hover:text-indigo-200 hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <span className="text-indigo-300">{formatFieldLabel(emails[0].label, 0)}:</span>
                    <span>{emails[0].value.trim()}</span>
                  </a>
                )}

                {phones.slice(1).map((phone, idx) => {
                  const label = formatFieldLabel(phone.label, idx + 1);
                  return (
                    <a
                      key={phone.id || idx}
                      href={buildTelHref(phone.value)}
                      title={label}
                      className="inline-flex items-center gap-1.5 tabular-nums text-slate-300 hover:text-teal-200 hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0 text-teal-400" />
                      <span className="text-teal-300">{label}:</span>
                      <span>{phone.value.trim()}</span>
                    </a>
                  );
                })}

                {emails.slice(1).map((em, idx) => {
                  const label = formatFieldLabel(em.label, idx + 1);
                  return (
                    <a
                      key={em.id || idx}
                      href={`mailto:${em.value.trim()}`}
                      title={label}
                      className="inline-flex items-center gap-1.5 break-all text-slate-300 hover:text-teal-200 hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0 text-teal-400" />
                      <span className="text-teal-300">{label}:</span>
                      <span>{em.value.trim()}</span>
                    </a>
                  );
                })}

                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 hover:underline"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>WhatsApp Direct</span>
                </a>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:items-end">
              <button
                type="button"
                onClick={handleDownloadCv}
                title={activeCv ? `Download CV PDF (${activeCv.filename})` : 'Download CV PDF'}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                <span>Download CV</span>
              </button>
              {activeCv && (
                <p className="text-center text-xs font-mono text-slate-500 sm:text-right tabular-nums">
                  Active CV: {activeCv.filename} ({Math.max(1, Math.round(activeCv.size / 1024))} KB)
                </p>
              )}
            </div>
          </div>
        </section>

        <main className="min-h-[420px]">
          <AnimatePresence mode="wait">
            {activeTab === 'about' && (
              <motion.div
                key="about"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="space-y-8"
              >
                <div className="grid grid-cols-1 items-center gap-8 rounded-2xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-md md:grid-cols-12 md:p-8">
                  <div className="flex flex-col items-center space-y-3.5 md:col-span-4">
                    <div className="relative h-64 w-52 sm:h-72 sm:w-60 overflow-hidden rounded-2xl border border-indigo-500/25 shadow-2xl shadow-indigo-500/10">
                      <img
                        src={profile.avatarUrl || DEFAULT_AVATAR_URL}
                        alt={profile.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== DEFAULT_AVATAR_URL) {
                            e.currentTarget.src = DEFAULT_AVATAR_URL;
                          }
                        }}
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                    <div className="text-center space-y-0.5">
                      <h2 className="text-xl font-bold text-slate-100">{profile.name}</h2>
                      <p className="text-xs font-mono text-indigo-400">{profile.title}</p>
                    </div>
                  </div>

                  <div className="flex flex-col justify-center space-y-5 md:col-span-8">
                    <h2 className="text-2xl font-bold tracking-tight text-slate-100">About Me</h2>
                    <p className="whitespace-pre-line text-sm text-slate-400 leading-relaxed">
                      {profile.bio}
                    </p>

                    <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 text-xs font-mono text-slate-300 sm:grid-cols-2">
                      {phones[0] && (
                        <div className="flex min-w-0 items-center gap-2">
                          <Phone className="h-4 w-4 shrink-0 text-indigo-400" />
                          <a
                            href={buildTelHref(phones[0].value)}
                            className="break-all font-semibold text-slate-100 tabular-nums hover:text-indigo-300 hover:underline"
                            title={formatFieldLabel(phones[0].label, 0)}
                          >
                            {formatFieldLabel(phones[0].label, 0)}: {phones[0].value.trim()}
                          </a>
                        </div>
                      )}

                      {emails[0] && (
                        <div className="flex min-w-0 items-center gap-2">
                          <Mail className="h-4 w-4 shrink-0 text-indigo-400" />
                          <a
                            href={`mailto:${emails[0].value.trim()}`}
                            className="break-all font-semibold text-slate-100 hover:text-indigo-300 hover:underline"
                            title={formatFieldLabel(emails[0].label, 0)}
                          >
                            {formatFieldLabel(emails[0].label, 0)}: {emails[0].value.trim()}
                          </a>
                        </div>
                      )}

                      {phones.slice(1).map((phone, idx) => {
                        const label = formatFieldLabel(phone.label, idx + 1);
                        return (
                          <div key={phone.id || idx} className="flex min-w-0 items-center gap-2">
                            <Phone className="h-4 w-4 shrink-0 text-teal-400" />
                            <a
                              href={buildTelHref(phone.value)}
                              className="break-all tabular-nums hover:text-teal-300 hover:underline"
                              title={label}
                            >
                              {label}: {phone.value.trim()}
                            </a>
                          </div>
                        );
                      })}

                      {emails.slice(1).map((em, idx) => {
                        const label = formatFieldLabel(em.label, idx + 1);
                        return (
                          <div key={em.id || idx} className="flex min-w-0 items-center gap-2">
                            <Mail className="h-4 w-4 shrink-0 text-teal-400" />
                            <a
                              href={`mailto:${em.value.trim()}`}
                              className="break-all hover:text-teal-300 hover:underline"
                              title={label}
                            >
                              {label}: {em.value.trim()}
                            </a>
                          </div>
                        );
                      })}

                      <div className="flex min-w-0 items-center gap-2">
                        <WhatsAppIcon className="h-4 w-4 shrink-0 text-emerald-400" />
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-300 hover:text-emerald-200 hover:underline tabular-nums"
                          title={`Message ${primaryPhone} on WhatsApp`}
                        >
                          WhatsApp: {primaryPhone}
                        </a>
                      </div>

                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-indigo-400" />
                        <span className="break-words">{profile.location}</span>
                      </div>

                      {customFields.map((field, idx) => (
                        <div key={field.id || idx} className="flex min-w-0 items-center gap-2">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-400" />
                          <span className="break-words text-slate-300">
                            <span className="text-indigo-300">{field.label}:</span> {field.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                  {displayedStats.map((stat, idx) => (
                    <div
                      key={`${stat.label}-${idx}`}
                      className="min-w-0 rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-center backdrop-blur-sm hover:border-white/20 transition-colors sm:p-4"
                    >
                      <div className="break-words font-mono text-base font-bold text-indigo-300 sm:text-lg md:text-xl tabular-nums">
                        {stat.val}
                      </div>
                      <div className="mt-1 break-words text-xs text-slate-400">{stat.label}</div>
                    </div>
                  ))}
                </div>

                <div className="space-y-4">
                  <h3 className="text-base font-bold tracking-tight text-slate-200 font-mono">
                    Expertise Matrix
                  </h3>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {skillCategories.map((category) => {
                      const items = skills.filter(
                        (s) => (s.category || 'General').toLowerCase() === category.toLowerCase()
                      );
                      if (items.length === 0) return null;
                      return (
                        <div
                          key={category}
                          className="space-y-4 rounded-xl border border-white/10 bg-white/[0.02] p-5 hover:border-white/20 transition-colors"
                        >
                          <h4 className="flex items-center gap-2 border-b border-white/10 pb-2 text-sm font-bold text-indigo-400">
                            <CodeXml className="h-4 w-4" />
                            <span>{category}</span>
                          </h4>
                          <div className="space-y-3">
                            {items.map((skill) => (
                              <div key={skill.id || skill.name} className="space-y-1.5">
                                <div className="flex justify-between text-xs">
                                  <span className="font-medium text-slate-200">{skill.name}</span>
                                  <span className="font-mono text-slate-400 tabular-nums">
                                    {skill.level}%
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-900">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-500"
                                    style={{ width: `${skill.level}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'cv' && (
              <motion.div
                key="cv"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="space-y-8"
              >
                <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-indigo-500/20 bg-gradient-to-r from-indigo-950/40 via-slate-900/60 to-slate-900/40 p-5 backdrop-blur-md sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Briefcase className="h-5 w-5 text-indigo-400" />
                      <h2 className="text-lg font-bold text-slate-100">Curriculum Vitae</h2>
                    </div>
                    <p className="text-xs text-slate-400">
                      Complete structured professional resume and work history of {profile.name}.
                    </p>
                  </div>
                  <div className="flex w-full items-center gap-2.5 sm:w-auto">
                    <button
                      type="button"
                      onClick={onTriggerPrint}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap sm:flex-initial"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Print Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCv}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer whitespace-nowrap sm:flex-initial"
                    >
                      <Download className="h-4 w-4" />
                      <span>Download CV (PDF)</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                    <Briefcase className="h-5 w-5 text-indigo-400" />
                    <h2 className="text-lg font-bold text-slate-100 font-mono">Work History</h2>
                  </div>
                  <div className="ml-1.5 space-y-5 border-l border-white/10 pl-4 sm:ml-3 sm:space-y-6 sm:pl-6">
                    {experience.map((exp) => (
                      <div key={exp.id} className="group relative">
                        <span
                          aria-hidden="true"
                          className="absolute -left-[23px] top-5 h-3.5 w-3.5 rounded-full border-2 border-indigo-500 bg-[#050506] group-hover:bg-indigo-500 transition-colors sm:-left-[31px]"
                        />
                        <div className="rounded-2xl border border-white/10 bg-[#0c0c0e]/70 p-4 hover:border-white/20 transition-colors sm:p-5">
                          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <h3 className="text-base font-bold text-slate-100 group-hover:text-indigo-300 transition-colors">
                                {exp.role}
                              </h3>
                              <p className="mt-0.5 text-sm font-semibold text-indigo-400">
                                {exp.company}
                              </p>
                            </div>
                            <span className="text-xs font-mono text-slate-400 tabular-nums">
                              {exp.duration}
                            </span>
                          </div>
                          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
                            {exp.description}
                          </p>
                          {exp.skills && exp.skills.length > 0 && (
                            <p className="mt-3 text-xs font-mono text-indigo-300/90">
                              {exp.skills.join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                    <GraduationCap className="h-5 w-5 text-indigo-400" />
                    <h2 className="text-lg font-bold text-slate-100 font-mono">
                      Academic Background
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    {education.map((edu) => (
                      <div
                        key={edu.id}
                        className="rounded-xl border border-white/10 bg-[#0c0c0e]/60 p-5 hover:border-white/20 transition-colors"
                      >
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h3 className="text-sm font-bold text-slate-100">{edu.degree}</h3>
                            <p className="mt-0.5 text-xs font-semibold text-indigo-400">
                              {edu.institution}
                            </p>
                          </div>
                          <span className="text-xs font-mono text-slate-400 tabular-nums">
                            {edu.duration}
                          </span>
                        </div>
                        {edu.description && (
                          <p className="mt-2.5 text-xs text-slate-400 leading-relaxed">
                            {edu.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'projects' && (
              <motion.div
                key="projects"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h2 className="text-lg font-bold text-slate-100 font-mono">Completed Assets</h2>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {projects.length} Featured Builds
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {projects.map((project) => (
                    <article
                      key={project.id}
                      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0e]/70 hover:border-white/20 transition-colors"
                    >
                      <div className="relative h-44 overflow-hidden border-b border-white/10 bg-[#050506]">
                        {project.imageUrl ? (
                          <img
                            src={project.imageUrl}
                            alt={project.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover opacity-90 transition-transform duration-500 group-hover:scale-105 group-hover:opacity-100"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-950/60 to-slate-900 text-xs font-mono text-slate-400">
                            {project.title}
                          </div>
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#0c0c0e] via-transparent to-transparent opacity-70"
                        />
                      </div>

                      <div className="flex flex-1 flex-col space-y-3 p-5">
                        <h3 className="text-base font-bold text-slate-100 group-hover:text-indigo-300 transition-colors">
                          {project.title}
                        </h3>
                        <p className="flex-1 text-xs text-slate-400 leading-relaxed">
                          {project.description}
                        </p>
                        {project.technologies && project.technologies.length > 0 && (
                          <p className="pt-1 text-xs font-mono text-slate-400">
                            {project.technologies.join(' · ')}
                          </p>
                        )}
                        <div className="flex items-center gap-4 border-t border-white/10 pt-3 text-xs font-mono">
                          <button
                            type="button"
                            onClick={() => setSelectedProject(project)}
                            className="inline-flex items-center gap-1.5 text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Inspect Demo</span>
                          </button>
                          {sanitizeExternalUrl(project.githubUrl) && (
                            <a
                              href={sanitizeExternalUrl(project.githubUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
                            >
                              <FolderGit2 className="h-3.5 w-3.5" />
                              <span>Source</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'gallery' && (
              <motion.div
                key="gallery"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-md sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <ImageIcon className="h-5 w-5 text-teal-400" />
                      <h2 className="text-xl font-bold tracking-tight text-slate-100">
                        Album Gallery
                      </h2>
                      <span className="text-xs font-mono text-teal-400 tabular-nums">
                        · {gallery.length} {gallery.length === 1 ? 'Photo' : 'Photos'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Curated photo collection and engineering snapshots.
                    </p>
                  </div>
                </div>

                {gallery.length === 0 ? (
                  <div className="space-y-3 rounded-2xl border border-dashed border-white/15 bg-[#0c0c0e]/50 px-4 py-16 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-teal-500/20 bg-teal-500/10 text-teal-400">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-200">Album Gallery is Empty</h3>
                      <p className="mx-auto max-w-sm text-xs text-slate-400">
                        No photos have been published to the album yet.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                    {gallery.map((photo) => (
                      <div
                        key={photo.id}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0e]/80 text-left hover:border-teal-500/40 transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPhoto(photo)}
                          className="flex flex-1 flex-col text-left cursor-pointer"
                        >
                          <div className="relative aspect-square w-full overflow-hidden bg-neutral-950">
                            <img
                              src={photo.url}
                              alt={photo.title || 'Gallery photo'}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/80 via-black/20 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-teal-300">
                                <Maximize2 className="h-3.5 w-3.5" />
                                <span>View Fullscreen</span>
                              </span>
                            </div>
                          </div>
                          {photo.title && (
                            <div className="space-y-0.5 p-3">
                              <h4 className="truncate text-xs font-semibold text-slate-200">
                                {photo.title}
                              </h4>
                              {photo.caption && (
                                <p className="truncate text-xs text-slate-400">{photo.caption}</p>
                              )}
                            </div>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'contact' && (
              <motion.div
                key="contact"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 gap-8 lg:grid-cols-5"
              >
                <div className="space-y-4 lg:col-span-2">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-slate-100">Get In Touch</h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Available for senior engineering roles, architecture consulting, and technical
                      collaborations.
                    </p>
                  </div>

                  <div className="space-y-3 text-xs font-mono">
                    {phones[0] && (
                      <div className="flex items-center gap-3 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-4">
                        <Phone className="h-4 w-4 shrink-0 text-indigo-400" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-indigo-300">
                            {formatFieldLabel(phones[0].label, 0)}
                          </div>
                          <a
                            href={buildTelHref(phones[0].value)}
                            className="mt-0.5 block break-all tabular-nums font-semibold text-white hover:underline"
                          >
                            {phones[0].value.trim()}
                          </a>
                        </div>
                      </div>
                    )}

                    {emails[0] && (
                      <div className="flex items-center gap-3 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-4">
                        <Mail className="h-4 w-4 shrink-0 text-indigo-400" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-indigo-300">
                            {formatFieldLabel(emails[0].label, 0)}
                          </div>
                          <a
                            href={`mailto:${emails[0].value.trim()}`}
                            className="mt-0.5 block break-all font-semibold text-white hover:underline"
                          >
                            {emails[0].value.trim()}
                          </a>
                        </div>
                      </div>
                    )}

                    {phones.slice(1).map((phone, idx) => (
                      <div
                        key={phone.id || idx}
                        className="flex items-center gap-3 rounded-xl border border-teal-500/20 bg-[#0c0c0e]/60 p-4"
                      >
                        <Phone className="h-4 w-4 shrink-0 text-teal-400" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-teal-400">
                            {formatFieldLabel(phone.label, idx + 1)}
                          </div>
                          <a
                            href={buildTelHref(phone.value)}
                            className="mt-0.5 block break-all tabular-nums text-slate-200 hover:text-white hover:underline"
                          >
                            {phone.value.trim()}
                          </a>
                        </div>
                      </div>
                    ))}

                    {emails.slice(1).map((em, idx) => (
                      <div
                        key={em.id || idx}
                        className="flex items-center gap-3 rounded-xl border border-teal-500/20 bg-[#0c0c0e]/60 p-4"
                      >
                        <Mail className="h-4 w-4 shrink-0 text-teal-400" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-teal-400">
                            {formatFieldLabel(em.label, idx + 1)}
                          </div>
                          <a
                            href={`mailto:${em.value.trim()}`}
                            className="mt-0.5 block break-all text-slate-200 hover:text-white hover:underline"
                          >
                            {em.value.trim()}
                          </a>
                        </div>
                      </div>
                    ))}

                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 hover:border-emerald-400/60 hover:bg-emerald-500/15 transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#25D366] text-white shadow-md shadow-emerald-500/25">
                          <WhatsAppIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-emerald-300">WhatsApp</div>
                          <div className="mt-0.5 truncate text-slate-100 group-hover:text-white tabular-nums">
                            Message me directly · {primaryPhone}
                          </div>
                        </div>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-emerald-300 group-hover:translate-x-0.5 transition-transform" />
                    </a>

                    {customFields.map((field, idx) => (
                      <div
                        key={field.id || idx}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0c0c0e]/60 p-4"
                      >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-400" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-indigo-300">
                            {field.label}
                          </div>
                          <div className="mt-0.5 break-words text-slate-200">{field.value}</div>
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0c0c0e]/60 p-4">
                      <MapPin className="h-4 w-4 shrink-0 text-indigo-400" />
                      <div>
                        <div className="text-[11px] font-semibold text-slate-400">
                          Base Location
                        </div>
                        <div className="mt-0.5 text-slate-200">{profile.location}</div>
                      </div>
                    </div>

                    {(sanitizeExternalUrl(socials.linkedin) ||
                      sanitizeExternalUrl(socials.github) ||
                      sanitizeExternalUrl(socials.twitter) ||
                      sanitizeExternalUrl(socials.website)) && (
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#0c0c0e]/60 p-4">
                        {sanitizeExternalUrl(socials.linkedin) && (
                          <a
                            href={sanitizeExternalUrl(socials.linkedin)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-indigo-300 hover:text-indigo-200 hover:underline"
                          >
                            <Linkedin className="h-3.5 w-3.5" />
                            <span>LinkedIn</span>
                          </a>
                        )}
                        {sanitizeExternalUrl(socials.github) && (
                          <a
                            href={sanitizeExternalUrl(socials.github)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white hover:underline"
                          >
                            <Github className="h-3.5 w-3.5" />
                            <span>GitHub</span>
                          </a>
                        )}
                        {sanitizeExternalUrl(socials.twitter) && (
                          <a
                            href={sanitizeExternalUrl(socials.twitter)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white hover:underline"
                          >
                            <Twitter className="h-3.5 w-3.5" />
                            <span>Twitter</span>
                          </a>
                        )}
                        {sanitizeExternalUrl(socials.website) && (
                          <a
                            href={sanitizeExternalUrl(socials.website)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-teal-300 hover:text-teal-200 hover:underline"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            <span>Website</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <form
                    onSubmit={handleContactSubmit}
                    className="space-y-4 rounded-2xl border border-white/10 bg-[#0c0c0e]/70 p-6 backdrop-blur-md"
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-name"
                          className="block text-xs font-mono text-slate-400"
                        >
                          Full Name *
                        </label>
                        <input
                          id="contact-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your full name"
                          className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-email"
                          className="block text-xs font-mono text-slate-400"
                        >
                          Email Address *
                        </label>
                        <input
                          id="contact-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@domain.com"
                          className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="contact-subject"
                        className="block text-xs font-mono text-slate-400"
                      >
                        Subject
                      </label>
                      <input
                        id="contact-subject"
                        type="text"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Project consultation or interview request"
                        className="w-full rounded-xl border border-white/10 bg-[#050506] px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="contact-message"
                        className="block text-xs font-mono text-slate-400"
                      >
                        Message *
                      </label>
                      <textarea
                        id="contact-message"
                        rows={4}
                        required
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Share your role, architecture challenge, or timeline..."
                        className="w-full rounded-xl border border-white/10 bg-[#050506] p-3 text-sm text-slate-200 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    {formError && (
                      <p className="rounded-lg border border-red-900/40 bg-red-950/30 p-2.5 text-xs text-red-400">
                        {formError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/15 hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer disabled:opacity-60"
                    >
                      <Send className="h-4 w-4" />
                      <span>{submitting ? 'Sending...' : 'Send Submission'}</span>
                    </button>

                    <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                      <a
                        href={buildWhatsAppUrl(
                          primaryPhone,
                          profile.name,
                          message.trim()
                            ? `Hi ${profile.name}, I'm ${name.trim() || 'reaching out'} (${
                                email.trim() || 'via portfolio'
                              }).\nSubject: ${subject.trim() || 'Opportunity'}\n\n${message.trim()}`
                            : undefined
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        <span>Send via WhatsApp</span>
                      </a>
                      <a
                        href={`mailto:${primaryEmail}?subject=${encodeURIComponent(
                          subject.trim() || 'Portfolio Inquiry'
                        )}&body=${encodeURIComponent(
                          message.trim()
                            ? `From: ${name.trim()} (${email.trim()})\n\n${message.trim()}`
                            : `Hi ${profile.name},`
                        )}`}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors"
                      >
                        <Mail className="h-4 w-4 text-indigo-400" />
                        <span>Send Direct Email</span>
                      </a>
                    </div>
                  </form>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <footer className="flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 pb-4 text-xs font-mono text-slate-400 sm:flex-row">
          <p>
            © {new Date().getFullYear()} {profile.name}. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            {sanitizeExternalUrl(socials.github) && (
              <a
                href={sanitizeExternalUrl(socials.github)}
                target="_blank"
                rel="noreferrer"
                aria-label="GitHub"
                className="hover:text-slate-300 transition-colors"
              >
                <Github className="h-4 w-4" />
              </a>
            )}
            {sanitizeExternalUrl(socials.linkedin) && (
              <a
                href={sanitizeExternalUrl(socials.linkedin)}
                target="_blank"
                rel="noreferrer"
                aria-label="LinkedIn"
                className="hover:text-slate-300 transition-colors"
              >
                <Linkedin className="h-4 w-4" />
              </a>
            )}
            {sanitizeExternalUrl(socials.twitter) && (
              <a
                href={sanitizeExternalUrl(socials.twitter)}
                target="_blank"
                rel="noreferrer"
                aria-label="Twitter"
                className="hover:text-slate-300 transition-colors"
              >
                <Twitter className="h-4 w-4" />
              </a>
            )}
            {sanitizeExternalUrl(socials.website) && (
              <a
                href={sanitizeExternalUrl(socials.website)}
                target="_blank"
                rel="noreferrer"
                aria-label="Website"
                className="hover:text-slate-300 transition-colors"
              >
                <Globe className="h-4 w-4" />
              </a>
            )}
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Message on WhatsApp"
                title="Message directly on WhatsApp"
                className="text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                <WhatsAppIcon className="h-4 w-4" />
              </a>
            )}
            <span aria-hidden="true" className="h-3 w-px bg-white/15" />
            <button
              type="button"
              onClick={onNavigateToAdmin}
              title="Administrative Control Center (Passcode Protected)"
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-teal-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5 text-indigo-400" />
              <span>Admin Console</span>
            </button>
          </div>
        </footer>
      </div>

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} />

      <AnimatePresence>
        {selectedProject && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0e] shadow-2xl"
            >
              {selectedProject.imageUrl && (
                <div className="relative h-64 w-full bg-[#050506]">
                  <img
                    src={selectedProject.imageUrl}
                    alt={selectedProject.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedProject(null)}
                    aria-label="Close project preview"
                    className="absolute top-3 right-3 rounded-full bg-black/70 p-2 text-white hover:bg-black transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              <div className="space-y-4 p-6">
                <div className="flex items-start justify-between gap-4">
                  <h3 id="project-modal-title" className="text-xl font-bold text-slate-100">
                    {selectedProject.title}
                  </h3>
                  {!selectedProject.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setSelectedProject(null)}
                      aria-label="Close project preview"
                      className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {selectedProject.description}
                </p>
                {selectedProject.technologies.length > 0 && (
                  <p className="text-xs font-mono text-indigo-300">
                    Stack: {selectedProject.technologies.join(' · ')}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/10 pt-4">
                  {sanitizeExternalUrl(selectedProject.liveUrl) && (
                    <a
                      href={sanitizeExternalUrl(selectedProject.liveUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-2 text-xs font-semibold text-teal-300 hover:bg-teal-500/20 transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Live Demo</span>
                    </a>
                  )}
                  {sanitizeExternalUrl(selectedProject.githubUrl) && (
                    <a
                      href={sanitizeExternalUrl(selectedProject.githubUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors"
                    >
                      <Github className="h-3.5 w-3.5" />
                      <span>View Repository</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedProject(null)}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                  >
                    Close Preview
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedPhoto && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xl"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="relative flex max-h-[90vh] w-full max-w-4xl flex-col items-center justify-center"
            >
              <div className="mb-3 flex items-center gap-2 self-end">
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  aria-label="Close fullscreen image"
                  className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <img
                src={selectedPhoto.url}
                alt={selectedPhoto.title || 'Photo detail'}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] max-w-full rounded-xl border border-white/10 object-contain shadow-2xl"
              />
              {selectedPhoto.title && (
                <div className="mt-3 text-center space-y-1">
                  <h3 className="text-sm font-mono font-bold text-slate-100">
                    {selectedPhoto.title}
                  </h3>
                  {selectedPhoto.caption && (
                    <p className="text-xs text-slate-400">{selectedPhoto.caption}</p>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0c0c0e] p-6 text-center shadow-2xl"
            >
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-100">Submission Received</h3>
                <p className="text-sm text-slate-400">
                  Your message has been saved to {profile.name}&apos;s inbox. You can also send it
                  directly to her WhatsApp or Email now for an immediate reply.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                <a
                  href={buildWhatsAppUrl(
                    primaryPhone,
                    profile.name,
                    lastSubmitted
                      ? `Hi ${profile.name}, I'm ${lastSubmitted.name} (${lastSubmitted.email}).\nSubject: ${lastSubmitted.subject}\n\n${lastSubmitted.message}`
                      : undefined
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110 transition-all"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Send on WhatsApp</span>
                </a>
                <a
                  href={`mailto:${primaryEmail}?subject=${encodeURIComponent(
                    lastSubmitted?.subject || 'Portfolio Inquiry'
                  )}&body=${encodeURIComponent(
                    lastSubmitted
                      ? `From: ${lastSubmitted.name} (${lastSubmitted.email})\n\n${lastSubmitted.message}`
                      : ''
                  )}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-all"
                >
                  <Mail className="h-4 w-4 text-indigo-400" />
                  <span>Email Direct</span>
                </a>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:from-blue-500 hover:to-indigo-500 transition-all cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Message me on WhatsApp"
          title="Message on WhatsApp"
          className="group fixed bottom-3 left-3 z-40 inline-flex items-center gap-2.5 rounded-2xl border border-emerald-400/40 bg-[#080f0c]/90 px-3 py-2.5 text-xs font-semibold text-white shadow-[0_14px_38px_rgba(37,211,102,0.28)] backdrop-blur-xl transition-all hover:scale-[1.03] hover:border-emerald-300/70 hover:bg-[#0d1a14] sm:bottom-5 sm:left-5 sm:px-3.5 print:hidden"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow-[0_0_16px_rgba(37,211,102,0.55)] transition-transform group-hover:scale-105">
            <WhatsAppIcon className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline pr-0.5 text-xs font-bold text-slate-100">WhatsApp</span>
        </a>
      )}
    </div>
  );
}
