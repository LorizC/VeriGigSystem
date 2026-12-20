# VeriGig freelancer and client features

Working draft based on screenshots 443–453. The proposed pages, labels and rules are open for review.

## Two ways to start work

Keep the existing job flow. A client posts a brief, freelancers apply, and the client selects a proposal.

Add a service flow for clients who already know what they need. A freelancer publishes a service with a scope, price, delivery time and availability. A client requests a date and describes the work. The freelancer accepts or declines. Acceptance creates one assignment in Work & milestones. The client then funds the agreed milestone through the existing escrow flow.

Show **Accepted · awaiting funding** separately from **Funded · ready to start**. A booking request or chat message alone should never release funds.

## Proposed pages

| Page | Client | Freelancer |
| --- | --- | --- |
| Home | Search services by keyword and category. Compare price, delivery time, verified credentials and ratings. Keep Post a job visible. | See pending requests, upcoming work, revisions and recommended jobs. Offer a shortcut to publish a service. |
| Services | Browse listings and open a freelancer profile before requesting work. | Create, edit, pause, archive and restore listings. Preserve agreed terms on existing bookings. |
| Bookings | Track requests, withdraw pending requests and open accepted work. | Accept or decline requests and review the upcoming schedule. |
| Messages | Discuss scope and delivery with the booked freelancer. | Keep conversations grouped by booking or assigned project. |
| Notifications | Filter requests, proposals, deliveries, payments, disputes and account updates. | Filter invitations, selection, funding, revisions, ratings and account updates. |
| Profile | Edit client details and see completed projects and spending. | Manage skills, credentials, portfolio, availability, completed work and rating breakdown. |
| Settings | Manage alerts, account security, help and reports. | Include the same controls plus service visibility and availability. |

Keep My job postings and Applicants for clients, Job board and My applications for freelancers, and Work & milestones for both.

## Details worth testing

- Search bookings by service or participant. Filter by status and date. Offer Today and Scheduled when work has a specific start time. Keep remote projects with flexible deadlines visible under All.
- Show location filters only for on-site services. Allow manual city entry and make device location optional.
- Use actual completed work and reviews for reputation. Show “No reviews yet” until a rating exists. Keep credential verification distinct from client feedback.
- Limit conversations to participants. Link each thread to its booking or project so users can find the agreed terms.
- Give empty pages a useful next step, such as Browse services or Publish your first service.

## Open decisions

1. Should the first release cover remote work only or include local services with time slots?
2. Should one account support both roles? Keep separate role permissions until self-booking, self-rating and verification rules are defined.
3. What cancellation and rescheduling rules apply after funding? Keep funded changes within the escrow and dispute process.

Start by testing one listing from publication through booking, acceptance, funding, delivery and review. Check that declining a request creates no assignment and that archiving a service leaves active work accessible.
