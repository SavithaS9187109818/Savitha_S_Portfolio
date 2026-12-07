export interface ContactField {
  id: string;
  label: string;
  value: string;
}

export interface SocialLinks {
  github?: string;
  linkedin?: string;
  twitter?: string;
  website?: string;
}

export interface Profile {
  name: string;
  title: string;
  bio: string;
  avatarUrl: string;
  email: string;
  alternateEmail?: string;
  phone: string;
  alternatePhone?: string;
  phones?: ContactField[];
  emails?: ContactField[];
  customFields?: ContactField[];
  location: string;
  availabilityText?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  socials: SocialLinks;
}

export interface ExperienceItem {
  id: string;
  company: string;
  role: string;
  duration: string;
  description: string;
  skills: string[];
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  liveUrl?: string;
  githubUrl?: string;
  technologies: string[];
}

export interface SkillItem {
  id: string;
  name: string;
  category: string;
  level: number;
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  duration: string;
  description?: string;
}

export interface StatItem {
  label: string;
  val: string;
}

export interface GalleryItem {
  id: string;
  url: string;
  title: string;
  caption?: string;
  createdAt?: string;
}

export interface PortfolioData {
  profile: Profile;
  experience: ExperienceItem[];
  projects: ProjectItem[];
  skills: SkillItem[];
  education: EducationItem[];
  stats: StatItem[];
  gallery?: GalleryItem[];
  updatedAt?: string;
  version?: number;
}

export interface UploadedFileMeta {
  filename: string;
  size: number;
  uploadedAt: string;
  url: string;
}

export interface StoredUploadedFile {
  filename: string;
  size: number;
  uploadedAt: string;
  mimeType: string;
  base64Data: string;
}

export interface ContactSubmission {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export type StorageMode = 'cloud' | 'file' | 'ephemeral';

export interface VersionInfo {
  version: number;
  filesVersion: number;
  updatedAt: string;
  storageMode: StorageMode;
}
