// BOOK'D Terms & Conditions — generated from BOOKD_TERMS.docx.
// To update the terms: edit the text below, then bump TERMS_VERSION (and TERMS_EFFECTIVE_DATE)
// so new signups record which version they accepted.

export interface TermsBlockParagraph { type: 'p'; text: string }
export interface TermsBlockList { type: 'list'; items: string[] }
export type TermsBlock = TermsBlockParagraph | TermsBlockList;

export interface TermsSection {
  number: number;
  title: string;
  blocks: TermsBlock[];
}

export const TERMS_VERSION = '2026-12-08';
export const TERMS_EFFECTIVE_DATE = '8 December 2026';

export const TERMS_SECTIONS: TermsSection[] = [
  {
    "number": 1,
    "title": "Introduction and Acceptance of Terms",
    "blocks": [
      {
        "type": "p",
        "text": "By accessing, registering, creating an account, publishing a profile, requesting a booking, accepting a booking, or using any service provided by BOOK'D, you acknowledge that you have read, understood, and agreed to these Terms & Conditions."
      },
      {
        "type": "p",
        "text": "These terms apply to all users, including creative professionals, models, talents, photographers, videographers, directors, makeup artists, hairstylists, stylists, content creators, brands, designers, businesses, agencies, production companies, and clients."
      },
      {
        "type": "p",
        "text": "Users who do not agree to these terms should discontinue their use of the platform."
      }
    ]
  },
  {
    "number": 2,
    "title": "Nature and Purpose of the Platform",
    "blocks": [
      {
        "type": "p",
        "text": "BOOK'D operates as an independent creative directory and networking platform designed to facilitate connections between creative professionals, talents, and potential clients."
      },
      {
        "type": "p",
        "text": "The platform provides a digital space for users to showcase their portfolios, discover creative professionals, communicate, explore opportunities, and arrange independent bookings and collaborations."
      },
      {
        "type": "p",
        "text": "The platform does not act as:"
      },
      {
        "type": "list",
        "items": [
          "A talent or modeling agency.",
          "An employment or recruitment agency.",
          "A production company.",
          "An employer or representative of any user.",
          "A guarantor of payments or professional services.",
          "A party to agreements entered into between users.",
          "A supervisor of independently organized projects."
        ]
      },
      {
        "type": "p",
        "text": "Unless expressly agreed otherwise in writing, all professional relationships established through the platform remain independent relationships between the parties involved."
      }
    ]
  },
  {
    "number": 3,
    "title": "No Guarantees or Warranties",
    "blocks": [
      {
        "type": "p",
        "text": "To the maximum extent permitted by applicable law, the platform is provided on an \"as is\" and \"as available\" basis."
      },
      {
        "type": "p",
        "text": "BOOK'D makes no express or implied guarantees regarding:"
      },
      {
        "type": "list",
        "items": [
          "The availability of bookings or professional opportunities.",
          "The number or frequency of booking requests received.",
          "Employment, income, revenue, or financial success.",
          "Profile visibility, exposure, or engagement.",
          "The discovery or selection of creative professionals.",
          "The availability, reliability, qualifications, or professionalism of users.",
          "The accuracy or authenticity of user-provided information.",
          "The legitimacy of independently advertised projects.",
          "The quality or completion of services.",
          "The success or outcome of any project or collaboration.",
          "The receipt of payments or compensation.",
          "The punctuality of payments.",
          "The safety or suitability of independently organized projects or locations.",
          "Uninterrupted or error-free operation of the platform."
        ]
      },
      {
        "type": "p",
        "text": "Creating a profile, purchasing a subscription, or using any platform feature does not guarantee bookings, employment, clients, financial compensation, or professional opportunities."
      }
    ]
  },
  {
    "number": 4,
    "title": "Independent Bookings and Personal Responsibility",
    "blocks": [
      {
        "type": "p",
        "text": "All booking requests, offers, acceptances, negotiations, collaborations, and professional engagements are undertaken voluntarily by the users involved."
      },
      {
        "type": "p",
        "text": "By accepting or confirming a booking, each user acknowledges that they are independently responsible for their decision to participate."
      },
      {
        "type": "p",
        "text": "Before accepting a booking, users are responsible for reviewing and confirming relevant information, including:"
      },
      {
        "type": "list",
        "items": [
          "The identity of the parties involved.",
          "The nature and purpose of the project.",
          "The date, time, duration, and location.",
          "Working conditions and expectations.",
          "Compensation and payment deadlines.",
          "Required services and deliverables.",
          "Image, video, and content usage rights.",
          "Transportation and accommodation arrangements.",
          "Cancellation and rescheduling policies.",
          "Any additional contractual obligations."
        ]
      },
      {
        "type": "p",
        "text": "Users have the right to decline opportunities, request additional information, negotiate terms, and refuse conditions they consider inappropriate, unsafe, or unacceptable."
      },
      {
        "type": "p",
        "text": "Acceptance of a booking does not constitute consent to undisclosed activities, unsafe conditions, harassment, or unlawful conduct."
      },
      {
        "type": "p",
        "text": "The platform's involvement in facilitating a connection does not constitute approval, endorsement, or a guarantee of the booking."
      }
    ]
  },
  {
    "number": 5,
    "title": "Payments, Compensation, and Financial Responsibility",
    "blocks": [
      {
        "type": "p",
        "text": "Unless expressly stated otherwise, all financial arrangements are established directly between clients and creative professionals."
      },
      {
        "type": "p",
        "text": "Users are independently responsible for negotiating, confirming, documenting, and fulfilling payment agreements."
      },
      {
        "type": "p",
        "text": "BOOK'D does not guarantee or assume responsibility for:"
      },
      {
        "type": "list",
        "items": [
          "Delayed payments.",
          "Late payments.",
          "Partial payments.",
          "Non-payment.",
          "Outstanding invoices.",
          "Unpaid balances.",
          "Refusal to pay.",
          "Disputed rates or compensation.",
          "Unfulfilled financial commitments.",
          "Unauthorized deductions.",
          "Additional expenses.",
          "Reimbursement of transportation or accommodation costs.",
          "Currency conversion fees.",
          "Banking or transaction fees.",
          "Financial losses resulting from independently arranged bookings.",
          "The financial ability or willingness of a client to pay."
        ]
      },
      {
        "type": "p",
        "text": "The platform is not obligated to advance, replace, reimburse, recover, or settle payments owed by one user to another, except where required by law or expressly agreed in writing."
      },
      {
        "type": "p",
        "text": "Creative professionals are encouraged to obtain written confirmation of compensation, payment methods, payment deadlines, and any applicable deposits before commencing work."
      },
      {
        "type": "p",
        "text": "Clients remain responsible for fulfilling their agreed financial obligations."
      },
      {
        "type": "p",
        "text": "Any payment dispute must primarily be resolved between the parties involved, without prejudice to their legal rights."
      }
    ]
  },
  {
    "number": 6,
    "title": "Cancellations, Rescheduling, and No-Shows",
    "blocks": [
      {
        "type": "p",
        "text": "The platform does not guarantee that confirmed bookings will proceed as scheduled."
      },
      {
        "type": "p",
        "text": "Clients and creative professionals are independently responsible for establishing cancellation, rescheduling, and refund arrangements."
      },
      {
        "type": "p",
        "text": "Subject to applicable law, the platform is not responsible for losses arising from:"
      },
      {
        "type": "list",
        "items": [
          "Last-minute cancellations.",
          "Changes to project dates or locations.",
          "Rescheduled or postponed bookings.",
          "Failure to attend a confirmed booking.",
          "Late arrivals.",
          "Early termination of projects.",
          "Changes in project requirements.",
          "Loss of anticipated income.",
          "Travel or accommodation expenses.",
          "Unfulfilled professional commitments."
        ]
      },
      {
        "type": "p",
        "text": "Users are encouraged to establish clear written cancellation policies before confirming a booking."
      }
    ]
  },
  {
    "number": 7,
    "title": "Verification and Due Diligence",
    "blocks": [
      {
        "type": "p",
        "text": "While the platform may implement verification, moderation, or account review procedures, such measures do not constitute a guarantee of a user's identity, qualifications, reliability, intentions, or professional conduct."
      },
      {
        "type": "p",
        "text": "Users are responsible for conducting reasonable independent due diligence before entering into professional arrangements."
      },
      {
        "type": "p",
        "text": "The platform does not guarantee the accuracy of:"
      },
      {
        "type": "list",
        "items": [
          "User identities.",
          "Professional experience.",
          "Qualifications or certifications.",
          "Portfolios and previous work.",
          "Client or company information.",
          "Project descriptions.",
          "References and recommendations.",
          "User reviews and ratings."
        ]
      },
      {
        "type": "p",
        "text": "Verification badges, featured profiles, recommendations, or profile visibility do not constitute an endorsement or guarantee by the platform."
      }
    ]
  },
  {
    "number": 8,
    "title": "Safety and Working Conditions",
    "blocks": [
      {
        "type": "p",
        "text": "Users are responsible for exercising reasonable care when communicating with other users, attending meetings, participating in shoots, or accepting professional engagements."
      },
      {
        "type": "p",
        "text": "Clients and project organizers are responsible for providing lawful, appropriate, and reasonably safe working environments."
      },
      {
        "type": "p",
        "text": "The platform does not directly supervise, manage, or control independently organized projects, shooting locations, studios, workplaces, or meetings."
      },
      {
        "type": "p",
        "text": "Users are encouraged to confirm project details, communicate concerns, and leave any environment they reasonably consider unsafe."
      },
      {
        "type": "p",
        "text": "No booking or agreement requires a user to tolerate harassment, exploitation, discrimination, coercion, inappropriate behavior, or unsafe working conditions."
      },
      {
        "type": "p",
        "text": "Users should report suspicious, abusive, fraudulent, or inappropriate conduct to the platform and, where appropriate, the relevant authorities."
      },
      {
        "type": "p",
        "text": "Nothing in these terms removes the platform's own safety obligations under applicable law."
      }
    ]
  },
  {
    "number": 9,
    "title": "Professional Conduct",
    "blocks": [
      {
        "type": "p",
        "text": "All users are expected to maintain professional, respectful, honest, and lawful conduct."
      },
      {
        "type": "p",
        "text": "The following activities are strictly prohibited:"
      },
      {
        "type": "list",
        "items": [
          "Harassment, bullying, or intimidation.",
          "Discrimination.",
          "Fraud, scams, or deceptive practices.",
          "Exploitation or coercion.",
          "Impersonation or identity theft.",
          "Misrepresentation of professional experience.",
          "Unauthorized use of personal information.",
          "Unauthorized distribution of images or content.",
          "Unlawful or inappropriate booking requests.",
          "Threatening or abusive communication.",
          "Violation of intellectual property rights.",
          "Any activity that compromises the safety or integrity of the community."
        ]
      },
      {
        "type": "p",
        "text": "The platform reserves the right to investigate reported violations and take appropriate action, including account suspension, content removal, permanent account termination, or reporting to relevant authorities where appropriate."
      }
    ]
  },
  {
    "number": 10,
    "title": "Users Under the Age of 18",
    "blocks": [
      {
        "type": "p",
        "text": "Users under the age of 18 may only access or participate in the platform where legally permitted and with the required consent and involvement of a parent or legal guardian."
      },
      {
        "type": "p",
        "text": "Any booking involving a minor must comply with applicable child protection, employment, working hours, supervision, consent, and safeguarding requirements."
      },
      {
        "type": "p",
        "text": "Clients and project organizers must obtain all necessary permissions before engaging a minor."
      },
      {
        "type": "p",
        "text": "The platform strictly prohibits the exploitation of minors and any unlawful, sexualized, inappropriate, or unsafe booking involving minors."
      },
      {
        "type": "p",
        "text": "Acceptance of these terms by a minor does not waive any legal protections or safeguarding obligations."
      }
    ]
  },
  {
    "number": 11,
    "title": "User Profiles and Submitted Information",
    "blocks": [
      {
        "type": "p",
        "text": "Users are responsible for maintaining accurate, truthful, current, and lawful profile information."
      },
      {
        "type": "p",
        "text": "Users must ensure that they have the necessary rights and permissions to upload, publish, or distribute any content submitted to the platform."
      },
      {
        "type": "p",
        "text": "This includes:"
      },
      {
        "type": "list",
        "items": [
          "Photographs.",
          "Videos.",
          "Portfolios.",
          "Professional biographies.",
          "Logos and branding.",
          "Contact information.",
          "References and credentials.",
          "Other promotional materials."
        ]
      },
      {
        "type": "p",
        "text": "The platform reserves the right to remove misleading, unauthorized, inappropriate, or unlawful content."
      },
      {
        "type": "p",
        "text": "Users must not create fraudulent profiles, impersonate other individuals, or misrepresent their professional identity."
      }
    ]
  },
  {
    "number": 12,
    "title": "Intellectual Property and Content Usage",
    "blocks": [
      {
        "type": "p",
        "text": "Users retain ownership of their original content, subject to any existing third-party rights or contractual agreements."
      },
      {
        "type": "p",
        "text": "By uploading content, users grant the platform a non-exclusive license to host, display, reproduce, and format such content as reasonably necessary to operate and provide the directory services."
      },
      {
        "type": "p",
        "text": "Any additional promotional use of user content shall be subject to applicable permissions and laws."
      },
      {
        "type": "p",
        "text": "The platform does not automatically grant clients or other users permission to download, reproduce, publish, commercially exploit, or distribute another user's content."
      },
      {
        "type": "p",
        "text": "All image rights, licensing arrangements, usage periods, commercial permissions, and intellectual property agreements relating to independent projects must be established directly between the relevant parties."
      },
      {
        "type": "p",
        "text": "The platform is not responsible for unauthorized content usage by third parties, except where liability arises under applicable law."
      }
    ]
  },
  {
    "number": 13,
    "title": "Project Deliverables and Quality of Work",
    "blocks": [
      {
        "type": "p",
        "text": "Clients and creative professionals are responsible for establishing the scope, quality expectations, deadlines, and deliverables of their projects."
      },
      {
        "type": "p",
        "text": "The platform does not guarantee:"
      },
      {
        "type": "list",
        "items": [
          "The quality of creative services.",
          "The accuracy of completed work.",
          "Compliance with project briefs.",
          "Delivery within agreed deadlines.",
          "Client satisfaction.",
          "Creative compatibility.",
          "Completion of revisions.",
          "The commercial success of a project."
        ]
      },
      {
        "type": "p",
        "text": "Disagreements regarding creative direction, quality, deliverables, revisions, or project completion must primarily be resolved between the parties involved."
      }
    ]
  },
  {
    "number": 14,
    "title": "Independent Communication and External Agreements",
    "blocks": [
      {
        "type": "p",
        "text": "Users may communicate, negotiate, or enter into agreements independently, whether through the platform or through external communication channels."
      },
      {
        "type": "p",
        "text": "The platform does not control or supervise private communications, external contracts, meetings, or arrangements made outside its services."
      },
      {
        "type": "p",
        "text": "Users are responsible for maintaining appropriate records of their communications and agreements."
      },
      {
        "type": "p",
        "text": "The platform's introduction of one user to another does not make it a contracting party to their subsequent arrangements."
      }
    ]
  },
  {
    "number": 15,
    "title": "Disputes Between Users",
    "blocks": [
      {
        "type": "p",
        "text": "Any dispute arising from a booking, payment, collaboration, cancellation, professional relationship, or independent agreement must primarily be addressed between the parties involved."
      },
      {
        "type": "p",
        "text": "The platform may, at its discretion, review complaints, provide available records where lawful, or take appropriate action regarding violations of its policies."
      },
      {
        "type": "p",
        "text": "However, the platform is not obligated to act as a mediator, arbitrator, debt collector, legal representative, or financial guarantor."
      },
      {
        "type": "p",
        "text": "The platform does not guarantee that complaints will result in compensation, payment recovery, dispute resolution, or any particular outcome."
      },
      {
        "type": "p",
        "text": "Nothing in this section prevents users from exercising their legal rights or seeking assistance from relevant authorities."
      }
    ]
  },
  {
    "number": 16,
    "title": "Memberships, Subscriptions, and Platform Fees",
    "blocks": [
      {
        "type": "p",
        "text": "Where applicable, membership fees, subscription fees, listing fees, promotional fees, or other charges relate to access to specified platform services and features."
      },
      {
        "type": "p",
        "text": "Payment of any platform fee does not guarantee:"
      },
      {
        "type": "list",
        "items": [
          "Confirmed bookings.",
          "Increased income.",
          "Employment opportunities.",
          "Client inquiries.",
          "A minimum number of profile views.",
          "Professional recognition.",
          "Selection for projects.",
          "Financial returns."
        ]
      },
      {
        "type": "p",
        "text": "Applicable pricing, billing periods, renewal conditions, cancellation procedures, and refund policies shall be disclosed before purchase."
      },
      {
        "type": "p",
        "text": "Refunds and cancellations remain subject to the disclosed purchase terms and applicable consumer protection laws."
      }
    ]
  },
  {
    "number": 17,
    "title": "Technical Availability and Service Interruptions",
    "blocks": [
      {
        "type": "p",
        "text": "The platform does not guarantee uninterrupted access, continuous availability, or error-free operation."
      },
      {
        "type": "p",
        "text": "Services may be affected by maintenance, technical difficulties, software updates, security incidents, internet interruptions, or circumstances beyond the platform's reasonable control."
      },
      {
        "type": "p",
        "text": "To the extent permitted by law, the platform is not responsible for indirect losses arising from:"
      },
      {
        "type": "list",
        "items": [
          "Temporary service interruptions.",
          "Delayed notifications.",
          "Undelivered messages.",
          "Technical errors.",
          "Missed booking requests.",
          "Loss of anticipated opportunities.",
          "Third-party service interruptions."
        ]
      },
      {
        "type": "p",
        "text": "Users are encouraged to maintain independent copies of important project information, contracts, invoices, and professional communications."
      }
    ]
  },
  {
    "number": 18,
    "title": "Third-Party Services and External Links",
    "blocks": [
      {
        "type": "p",
        "text": "The platform may contain links to external websites, social media accounts, payment services, portfolios, or other third-party services."
      },
      {
        "type": "p",
        "text": "The platform does not control or guarantee the availability, accuracy, security, or reliability of independent third-party services."
      },
      {
        "type": "p",
        "text": "Users are responsible for reviewing the applicable terms and privacy policies of external services they choose to use."
      }
    ]
  },
  {
    "number": 19,
    "title": "Limitation of Liability",
    "blocks": [
      {
        "type": "p",
        "text": "To the maximum extent permitted by applicable law, BOOK'D, its owners, directors, employees, representatives, and affiliates shall not be liable for losses or damages arising solely from independent agreements, actions, omissions, or misconduct between users."
      },
      {
        "type": "p",
        "text": "Such losses may include:"
      },
      {
        "type": "list",
        "items": [
          "Delayed payments or non-payment.",
          "Financial disputes.",
          "Loss of income or anticipated earnings.",
          "Loss of business opportunities.",
          "Canceled or unsuccessful projects.",
          "Breach of independent agreements.",
          "Misrepresentation by users.",
          "Fraudulent booking requests.",
          "Professional disagreements.",
          "Unauthorized content usage.",
          "Property damage.",
          "Reputational damage.",
          "Incidents occurring during independently organized projects.",
          "Personal injury arising from circumstances outside the platform's reasonable control.",
          "Indirect or consequential damages."
        ]
      },
      {
        "type": "p",
        "text": "Nothing in these terms excludes or restricts liability for fraud, unlawful conduct, negligence where liability cannot legally be excluded, or any other responsibility that cannot be waived under applicable law."
      }
    ]
  },
  {
    "number": 20,
    "title": "User Indemnification",
    "blocks": [
      {
        "type": "p",
        "text": "To the extent permitted by applicable law, users agree to be responsible for reasonable losses, claims, damages, and expenses arising from their own unlawful conduct, material breach of these terms, infringement of third-party rights, or failure to fulfill their independent contractual obligations."
      },
      {
        "type": "p",
        "text": "This provision does not require users to indemnify the platform for losses caused by the platform's own unlawful conduct or other responsibilities that cannot legally be transferred."
      }
    ]
  },
  {
    "number": 21,
    "title": "Privacy and Personal Information",
    "blocks": [
      {
        "type": "p",
        "text": "The collection, processing, storage, and use of personal information shall be governed by the platform's Privacy Policy and applicable data protection laws."
      },
      {
        "type": "p",
        "text": "Users must respect the privacy of other individuals and must not misuse, unlawfully collect, distribute, or disclose personal information obtained through the platform."
      },
      {
        "type": "p",
        "text": "Users should exercise reasonable caution when sharing sensitive personal or financial information with other users."
      }
    ]
  },
  {
    "number": 22,
    "title": "Account Suspension and Termination",
    "blocks": [
      {
        "type": "p",
        "text": "The platform reserves the right to restrict, suspend, or terminate accounts for legitimate reasons, including:"
      },
      {
        "type": "list",
        "items": [
          "Violation of these Terms & Conditions.",
          "Fraudulent or misleading activity.",
          "Harassment or inappropriate conduct.",
          "Credible safety concerns.",
          "Unauthorized content usage.",
          "Repeated breaches of professional commitments.",
          "Illegal activities.",
          "Misuse of platform services."
        ]
      },
      {
        "type": "p",
        "text": "Account suspension or termination does not automatically cancel or release users from existing independent contractual or financial obligations."
      },
      {
        "type": "p",
        "text": "Any applicable notice, appeal, or refund rights shall remain subject to applicable law."
      }
    ]
  },
  {
    "number": 23,
    "title": "Force Majeure",
    "blocks": [
      {
        "type": "p",
        "text": "To the extent permitted by law, the platform shall not be responsible for failures or delays resulting from circumstances beyond its reasonable control, including natural disasters, government restrictions, civil unrest, power outages, internet disruptions, or other unforeseen events."
      },
      {
        "type": "p",
        "text": "This provision does not automatically release clients or creative professionals from their independent contractual obligations."
      }
    ]
  },
  {
    "number": 24,
    "title": "Amendments to Terms & Conditions",
    "blocks": [
      {
        "type": "p",
        "text": "The platform reserves the right to update or amend these Terms & Conditions as necessary to reflect changes in its services, policies, operations, or legal requirements."
      },
      {
        "type": "p",
        "text": "Material changes shall be communicated where required by applicable law."
      },
      {
        "type": "p",
        "text": "Continued use of the platform following the effective date of updated terms constitutes acceptance where legally valid."
      }
    ]
  },
  {
    "number": 25,
    "title": "Governing Law and Jurisdiction",
    "blocks": [
      {
        "type": "p",
        "text": "These Terms & Conditions shall be governed by the applicable laws of [Country/Jurisdiction]."
      },
      {
        "type": "p",
        "text": "Any legal dispute involving the platform shall be subject to the jurisdiction of the competent courts, without prejudice to mandatory consumer protection rights or other applicable legal protections."
      }
    ]
  },
  {
    "number": 26,
    "title": "Severability",
    "blocks": [
      {
        "type": "p",
        "text": "If any provision of these Terms & Conditions is determined to be invalid, unlawful, or unenforceable, the remaining provisions shall continue to apply to the extent permitted by law."
      }
    ]
  },
  {
    "number": 27,
    "title": "Final Acknowledgment and Acceptance",
    "blocks": [
      {
        "type": "p",
        "text": "By registering, accessing the platform, requesting a booking, accepting a booking, or participating in an independently arranged project, users acknowledge and agree that:"
      },
      {
        "type": "list",
        "items": [
          "The platform operates primarily as a creative directory and connection service.",
          "The platform does not guarantee bookings, employment, income, professional opportunities, or project outcomes.",
          "The platform does not guarantee timely payment or payment of any kind from other users.",
          "All independently accepted bookings are undertaken voluntarily and under the responsibility of the parties involved.",
          "Users are responsible for reviewing and confirming the terms of their professional engagements.",
          "The platform is not automatically a party to agreements established between users.",
          "Users remain responsible for fulfilling their own professional, contractual, and financial obligations.",
          "The platform's liability is limited to the extent permitted by applicable law."
        ]
      },
      {
        "type": "p",
        "text": "Acceptance of these terms does not waive any mandatory legal rights or protections."
      }
    ]
  },
  {
    "number": 28,
    "title": "Contact Information",
    "blocks": [
      {
        "type": "p",
        "text": "For questions, complaints, safety concerns, or reports relating to these Terms & Conditions, please contact:"
      },
      {
        "type": "p",
        "text": "Platform: www.bookdhaus.com"
      },
      {
        "type": "p",
        "text": "Email: info@bookdhaus.com"
      }
    ]
  }
];
