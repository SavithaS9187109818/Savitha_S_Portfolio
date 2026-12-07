import type { PortfolioData } from '../types';
import { getProfileEmails, getProfilePhones } from '../utils/helpers';

export function PrintResume({ data }: { data: PortfolioData }) {
  const { profile, experience, projects, skills, education } = data;
  const emails = getProfileEmails(profile).filter((e) => e.value.trim() !== '');
  const phones = getProfilePhones(profile).filter((p) => p.value.trim() !== '');

  return (
    <div className="hidden print:block bg-white text-slate-900 p-6 font-sans text-sm leading-relaxed">
      <header className="border-b border-slate-300 pb-4 mb-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{profile.name}</h1>
        <p className="text-sm font-semibold text-indigo-700 mt-0.5">{profile.title}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 font-mono">
          <span>{profile.location}</span>
          {emails.map((email, idx) => (
            <span key={email.id || idx}>· {email.value.trim()}</span>
          ))}
          {phones.map((phone, idx) => (
            <span key={phone.id || idx}>· {phone.value.trim()}</span>
          ))}
          {profile.socials?.linkedin && <span>· {profile.socials.linkedin}</span>}
        </div>
      </header>

      <section className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-2">
          Executive Summary
        </h2>
        <p className="text-xs text-slate-700">{profile.bio}</p>
      </section>

      <section className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-2">
          Experience
        </h2>
        <div className="space-y-3">
          {experience.map((exp) => (
            <div key={exp.id}>
              <div className="flex justify-between items-baseline">
                <h3 className="font-bold text-slate-900">
                  {exp.role} — {exp.company}
                </h3>
                <span className="text-xs font-mono text-slate-600">{exp.duration}</span>
              </div>
              <p className="text-xs text-slate-700 mt-1">{exp.description}</p>
              {exp.skills.length > 0 && (
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Stack: {exp.skills.join(' · ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-2">
          Selected Projects
        </h2>
        <div className="space-y-2.5">
          {projects.map((proj) => (
            <div key={proj.id}>
              <h3 className="font-bold text-slate-900">{proj.title}</h3>
              <p className="text-xs text-slate-700">{proj.description}</p>
              <p className="text-[11px] font-mono text-slate-500">{proj.technologies.join(' · ')}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-2">
          Technical Skills
        </h2>
        <p className="text-xs text-slate-700">
          {skills.map((skill) => `${skill.name} (${skill.level}%)`).join(' · ')}
        </p>
      </section>

      <section>
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1 mb-2">
          Education
        </h2>
        <div className="space-y-2">
          {education.map((edu) => (
            <div key={edu.id}>
              <div className="flex justify-between items-baseline">
                <h3 className="font-bold text-slate-900">{edu.degree}</h3>
                <span className="text-xs font-mono text-slate-600">{edu.duration}</span>
              </div>
              <p className="text-xs text-slate-700">{edu.institution}</p>
              {edu.description && <p className="text-xs text-slate-600 mt-0.5">{edu.description}</p>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
