export const categories = ['Best AI Match', 'Design & Creative', 'Writing & Copy', 'Video & Media', 'Marketing', 'Virtual Assistance', 'Tech & Web']

export const offers = [
  { initials: 'PC', name: 'Philip Cabangon', city: 'Manila', color: '#4f46e5', price: 12000, title: 'Brand Identity & Logo Design Kit', days: 5, match: 97, category: 1, description: 'Custom logo suite, brand guidelines, color palette, and social media launch templates with milestone escrow.' },
  { initials: 'RG', name: 'Ronalyn Garcia', city: 'Pasig', color: '#d97706', price: 6500, title: 'SEO Blog Writing & Sales Copy', days: 4, match: 95, category: 2, description: 'Conversion-focused landing page copy and 4 SEO-optimized articles tailored to your audience.' },
  { initials: 'NP', name: 'Nadine Paningbatan', city: 'Makati', color: '#7c3aed', price: 8500, title: 'Social Media Strategy & Content', days: 7, match: 93, category: 4, description: '30-day content calendar, caption copywriting, and ad campaign setup for growing brands.' },
  { initials: 'MC', name: 'Marco Cruz', city: 'Cebu', color: '#059669', price: 7000, title: 'Short-Form Video & Reels Editing', days: 3, match: 91, category: 3, description: '10 high-retention TikTok/Reels edits with dynamic captions, sound design, and color grading.' },
  { initials: 'AL', name: 'Ana Lim', city: 'Taguig', color: '#2563eb', price: 5500, title: 'Virtual Assistance & Bookkeeping', days: 5, match: 90, category: 5, description: 'Inbox & calendar management, invoice tracking, and monthly expense reconciliation.' },
  { initials: 'LC', name: 'Loriz Neil Carlos', city: 'Quezon City', color: '#0f172a', price: 15000, title: 'Business Website & Booking Flow', days: 7, match: 89, category: 6, description: 'Responsive landing page and booking portal built with clean code and milestone handoff.' },
]
export const money = (amount: number) => `₱${new Intl.NumberFormat('en-PH').format(amount)}`
export const skillLink = (query = '', category = 0) => `#/skills?${new URLSearchParams({ ...(query && { q: query }), ...(category && { category: String(category) }) })}`
