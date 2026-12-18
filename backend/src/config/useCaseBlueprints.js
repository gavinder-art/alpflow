// Automobile-researched Step 2 question blueprints for all 12 CRM Use Cases.
// Each question declares `target: 'script' | 'kb' | 'both'` so Step 3 & RAG splitter
// cleanly separate the short live call script from the Main Knowledge Base.
// Mirrors frontend/src/config/useCaseBlueprints.js

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const FEEDBACK_QUESTION_TYPES = [
  { value: 'rating_5', label: 'Rating (1–5)' },
  { value: 'rating_10', label: 'Rating (1–10)' },
  { value: 'yes_no', label: 'Yes / No' },
  { value: 'choice', label: 'Multiple Choice' },
  { value: 'open', label: 'Open-Ended' }
];

const FEEDBACK_PRESETS = {
  'Sales-Feedback': [
    {
      id: 'fb_sales_overall',
      type: 'rating_5',
      question: 'Overall showroom / delivery experience rating out of 5?',
      options: '',
      expectedAnswer: '',
      branchRule: 'If rating is 3 or below, apologize sincerely and promise Sales Manager callback within 4 hours.',
      required: true
    },
    {
      id: 'fb_sales_ontime',
      type: 'yes_no',
      question: 'Was your vehicle delivered on the promised date with complete explanation?',
      options: '',
      expectedAnswer: 'If any accessory or document is pending, note it down and tell the customer the Sales Manager will coordinate completion.',
      branchRule: 'If No, capture exact missing item or delay reason.',
      required: true
    },
    {
      id: 'fb_sales_area',
      type: 'choice',
      question: 'Which area can we improve further?',
      options: 'Sales Advisor Behavior, Delivery Process, Paperwork / Finance, Cleanliness, Everything was great',
      expectedAnswer: '',
      branchRule: '',
      required: false
    },
    {
      id: 'fb_sales_comment',
      type: 'open',
      question: 'Any additional feedback or suggestion for our dealership team?',
      options: '',
      expectedAnswer: '',
      branchRule: '',
      required: false
    }
  ],
  'Service-Feedback': [
    {
      id: 'fb_srv_overall',
      type: 'rating_5',
      question: 'How would you rate your overall workshop service experience out of 5?',
      options: '',
      expectedAnswer: '',
      branchRule: 'If rating is 3 or below, apologize and arrange Service Manager priority callback.',
      required: true
    },
    {
      id: 'fb_srv_resolved',
      type: 'yes_no',
      question: 'Was the main vehicle issue completely resolved in this service?',
      options: '',
      expectedAnswer: 'If the issue persists, offer a priority free re-inspection slot at the workshop.',
      branchRule: 'If No, capture the exact unresolved symptom and escalate to Service Manager.',
      required: true
    },
    {
      id: 'fb_srv_wash',
      type: 'choice',
      question: 'How was the washing, billing clarity, and advisor communication?',
      options: 'All Excellent, Washing needs improvement, Billing unclear, Advisor follow-up slow, Delivery delayed',
      expectedAnswer: 'For washing concerns, offer a complimentary re-wash within 48 hours at the workshop.',
      branchRule: '',
      required: false
    },
    {
      id: 'fb_srv_comment',
      type: 'open',
      question: 'Any specific suggestion for our service team?',
      options: '',
      expectedAnswer: '',
      branchRule: '',
      required: false
    }
  ]
};

const USE_CASE_BLUEPRINTS = {
  'Sales-Cold calling': {
    subtitle: 'Introduce your dealership, spark interest, qualify buying timeline & exchange, and book a visit.',
    showModelPricing: true,
    pricingLabel: 'Starting Ex-Showroom / On-Road Price',
    defaultColumns: ['Customer Name', 'Mobile Number', 'City', 'Interested Model'],
    questions: [
      {
        id: 'prospect_hook',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Who are you calling & what is the opening hook?',
        options: [
          { value: 'local_buyers', label: 'Local area prospects — highlight dealership benefits & offers' },
          { value: 'brand_owners', label: 'Existing OEM / vehicle owners — upgrade or exchange pitch' },
          { value: 'corporate_bulk', label: 'Corporate / fleet buyers — special pricing & fast delivery' }
        ],
        allowOther: true
      },
      {
        id: 'dealership_usps',
        type: 'multi',
        target: 'both',
        required: true,
        label: 'Top dealership USPs to mention in the pitch',
        options: [
          { value: 'ready_stock', label: 'Ready stock & fast delivery' },
          { value: 'best_exchange', label: 'Best exchange valuation for old vehicle' },
          { value: 'low_emi', label: 'Low down-payment & quick finance' },
          { value: 'doorstep_td', label: 'Doorstep test ride / test drive' },
          { value: 'free_accessories', label: 'Complimentary accessories / kit' }
        ],
        allowOther: true
      },
      {
        id: 'finance_highlight',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Finance / Low-EMI highlight (optional)',
        help: 'Leave blank if the team explains finance options later.',
        placeholder: 'e.g. Finance available from 10% down payment through leading banks'
      },
      {
        id: 'exchange_policy',
        type: 'radio',
        target: 'kb',
        required: true,
        label: 'Can customers exchange an old vehicle?',
        options: [
          { value: 'any_brand', label: 'Yes — any brand accepted for exchange' },
          { value: 'same_oem', label: 'Yes — same brand upgrade exchange' },
          { value: 'no', label: 'No exchange facility' }
        ]
      },
      {
        id: 'test_drive_mode',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Test drive / test ride availability',
        options: [
          { value: 'showroom_and_doorstep', label: 'Both showroom & doorstep test drive' },
          { value: 'showroom_only', label: 'At showroom only' },
          { value: 'none', label: 'Not offered on call' }
        ]
      },
      {
        id: 'qualification_fields',
        type: 'multi',
        target: 'script',
        required: true,
        label: 'What should the agent qualify before closing?',
        options: [
          { value: 'preferred_model', label: 'Preferred model' },
          { value: 'daily_km_or_fuel', label: 'Daily km / Fuel preference (Petrol, Diesel, CNG, EV)' },
          { value: 'buying_timeline', label: 'Buying timeline' },
          { value: 'cash_or_finance', label: 'Cash vs Finance' },
          { value: 'old_vehicle_exchange', label: 'Old vehicle to exchange' }
        ]
      },
      {
        id: 'trust_credibility_line',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Dealership Trust Defense (Optional — used only if customer doubts brand/service)',
        placeholder: 'e.g. Authorised showroom with 15+ years of experience — inspect vehicles & service bay in person'
      },
      {
        id: 'refusal_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'If customer says "Just browsing / not interested"',
        options: [
          { value: 'close_polite', label: 'Thank politely and end call immediately' },
          { value: 'one_usp_then_close', label: 'Share one quick USP/offer once, then close if still no' }
        ]
      }
    ]
  },

  'Sales-offer': {
    subtitle: 'Pitch active offers cleanly, keep full offer terms & model prices in RAG, and book showroom visits.',
    showModelPricing: true,
    pricingLabel: 'Starting Price (Optional)',
    defaultColumns: ['Customer Name', 'Mobile Number', 'Interested Model', 'City'],
    questions: [
      {
        id: 'offer_types',
        type: 'multi',
        target: 'both',
        required: true,
        label: 'Which offer types are active right now?',
        options: [
          { value: 'cash_discount', label: 'Cash discount' },
          { value: 'exchange_bonus', label: 'Exchange bonus' },
          { value: 'low_emi', label: 'Low EMI / Low down-payment' },
          { value: 'corporate_discount', label: 'Corporate / Govt employee discount' },
          { value: 'free_accessories', label: 'Free accessories / helmet / kit' },
          { value: 'festive_scheme', label: 'Festive / month-end special scheme' }
        ],
        allowOther: true
      },
      {
        id: 'offer_details',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'Exact offer details (amounts, models, benefits)',
        help: 'Stored in Knowledge Base & chunked automatically so the live call script stays short.',
        placeholder: 'e.g. Up to ₹15,000 cash discount + ₹20,000 exchange bonus on Creta & Exter. Free 1-year basic accessories kit on booking this week.'
      },
      {
        id: 'offer_validity',
        type: 'text',
        target: 'both',
        required: true,
        label: 'Offer validity / last date',
        placeholder: 'e.g. Valid till 31 December 2026 or while stock lasts'
      },
      {
        id: 'offer_terms',
        type: 'textarea',
        target: 'kb',
        required: false,
        label: 'Eligibility conditions & Terms (optional)',
        help: 'e.g. Variant restrictions, RC needed for exchange bonus, corporate ID proof.',
        placeholder: 'e.g. Exchange bonus applies only on valid RC transfer; corporate offer requires company ID.'
      },
      {
        id: 'stock_availability',
        type: 'radio',
        target: 'kb',
        required: true,
        label: 'Stock & delivery status for promoted models',
        options: [
          { value: 'ready_stock', label: 'Ready stock available for immediate delivery' },
          { value: 'fast_delivery', label: 'Delivery within 3–7 days on most variants' },
          { value: 'varies_by_variant', label: 'Depends on variant/color — team confirms' }
        ]
      },
      {
        id: 'primary_cta',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Primary goal / call-to-action on the call',
        options: [
          { value: 'showroom_visit', label: 'Book a showroom visit' },
          { value: 'test_drive', label: 'Book a test drive / test ride' },
          { value: 'quote_callback', label: 'Confirm interest for advisor quote callback' }
        ]
      }
    ]
  },

  'Sales-lead inquiry': {
    subtitle: 'Follow up warm online/walk-in enquiries, verify model choice, answer RAG FAQs, and lock a visit.',
    showModelPricing: true,
    pricingLabel: 'Starting Ex-Showroom / On-Road Price',
    defaultColumns: ['Customer Name', 'Mobile Number', 'Interested Model', 'Lead Source'],
    questions: [
      {
        id: 'lead_sources',
        type: 'multi',
        target: 'script',
        required: true,
        label: 'Where do these enquiries usually come from?',
        options: [
          { value: 'social_ads', label: 'Meta / Google Ads' },
          { value: 'website', label: 'Dealer / OEM Website' },
          { value: 'auto_portals', label: 'CarDekho / BikeWale / Justdial' },
          { value: 'walkin_missed', label: 'Walk-in / Missed call' }
        ]
      },
      {
        id: 'sheet_has_model',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Does your contact sheet include the model they enquired about?',
        options: [
          { value: 'yes', label: 'Yes — Interested Model column is in the sheet' },
          { value: 'no', label: 'No — agent should ask which model they want' }
        ]
      },
      {
        id: 'finance_exchange_details',
        type: 'textarea',
        target: 'kb',
        required: false,
        label: 'Finance, EMI & Exchange support details',
        placeholder: 'e.g. Tie-ups with HDFC, ICICI, SBI; same-day loan sanction; free old-vehicle valuation.'
      },
      {
        id: 'waiting_period_notes',
        type: 'textarea',
        target: 'kb',
        required: false,
        label: 'Stock / waiting period notes by model (optional)',
        placeholder: 'e.g. Popular variants in ready stock; select top trims 2 weeks waiting.'
      },
      {
        id: 'trust_credibility_line',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Dealership Trust Defense (Optional — used only if caller doubts service/brand)',
        placeholder: 'e.g. Authorised OEM showroom with experienced advisors — test drive & check terms transparently'
      },
      {
        id: 'test_drive_mode',
        type: 'radio',
        target: 'both',
        required: true,
        label: 'Test drive / test ride options',
        options: [
          { value: 'showroom_and_doorstep', label: 'Showroom & Doorstep test drive' },
          { value: 'showroom_only', label: 'Showroom test drive only' },
          { value: 'none', label: 'No test drive — showroom discussion only' }
        ]
      },
      {
        id: 'capture_details',
        type: 'multi',
        target: 'script',
        required: true,
        label: 'Key details the agent should note before closing',
        options: [
          { value: 'variant_color', label: 'Preferred variant / color' },
          { value: 'timeline', label: 'Purchase timeline' },
          { value: 'payment_mode', label: 'Cash vs Finance' },
          { value: 'visit_day', label: 'Preferred visit day & time' }
        ]
      }
    ]
  },

  'Sales-Feedback': {
    subtitle: 'Collect post-delivery / showroom visit feedback with multi-type questions & instant issue escalation.',
    showModelPricing: false,
    isFeedback: true,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Delivery Date'],
    questions: [
      {
        id: 'feedback_stage',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'When is this feedback call made?',
        options: [
          { value: 'after_delivery', label: 'After vehicle delivery' },
          { value: 'after_showroom_visit', label: 'After showroom visit / test drive' }
        ]
      },
      {
        id: 'feedback_questions',
        type: 'feedback_builder',
        target: 'script',
        required: true,
        label: 'Feedback questions to ask on the call',
        help: 'Mix Rating, Yes/No, Multiple Choice, and Open-Ended questions. Click "+ Add Answer / Reply Guide" on any item only if needed.'
      },
      {
        id: 'escalation_sla',
        type: 'text',
        target: 'script',
        required: true,
        label: 'Negative feedback escalation promise',
        placeholder: 'e.g. Sales Manager will call back within 4 hours to resolve'
      },
      {
        id: 'mention_oem_survey',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Should the agent mention the upcoming OEM official rating SMS/call?',
        options: [
          { value: 'yes', label: 'Yes — politely remind them to share a positive rating if satisfied' },
          { value: 'no', label: 'No — keep it internal to dealership feedback only' }
        ]
      }
    ]
  },

  'Sales-Lost leads': {
    subtitle: 'Respectfully reconnect with dropped sales leads, learn why they paused, and offer a fresh reason to revisit.',
    showModelPricing: true,
    pricingLabel: 'Current Starting Price (Optional)',
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Enquiry Date'],
    questions: [
      {
        id: 'lead_age',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How old are these lost / inactive leads?',
        options: [
          { value: '1_3_months', label: '1 to 3 months old' },
          { value: '3_6_months', label: '3 to 6 months old' },
          { value: '6_plus_months', label: '6+ months old' }
        ]
      },
      {
        id: 'winback_hook',
        type: 'textarea',
        target: 'both',
        required: true,
        label: 'What new benefit / win-back hook should the agent share?',
        placeholder: 'e.g. New festive exchange bonus, reduced waiting period (ready stock now), and revised finance scheme.'
      },
      {
        id: 'already_bought_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'If customer already bought elsewhere',
        options: [
          { value: 'thank_and_ask_reason', label: 'Congratulate politely, ask brief reason for feedback, then close' },
          { value: 'thank_and_close', label: 'Congratulate politely and close immediately' }
        ]
      },
      {
        id: 'winback_cta',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Desired next step if still considering buying',
        options: [
          { value: 'revised_quote_callback', label: 'Advisor calls back with a revised quotation' },
          { value: 'showroom_revisit', label: 'Book a quick showroom re-visit / test drive' }
        ]
      }
    ]
  },

  'Free Service': {
    subtitle: 'Remind owners of due free periodic services to protect warranty, explain inclusions, and book workshop slots.',
    showModelPricing: false,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Vehicle Number', 'Service Due Date'],
    questions: [
      {
        id: 'free_service_cycles',
        type: 'multi',
        target: 'both',
        required: true,
        label: 'Which free service cycles does this agent handle?',
        options: [
          { value: '1st_free', label: '1st Free Service' },
          { value: '2nd_free', label: '2nd Free Service' },
          { value: '3rd_free', label: '3rd Free Service' },
          { value: 'warranty_checkup', label: 'General Free Checkup Camp' }
        ]
      },
      {
        id: 'free_vs_chargeable',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'What is free vs chargeable?',
        placeholder: 'e.g. Labor & multi-point inspection are free; engine oil, filters, and consumables are chargeable as per OEM norms.'
      },
      {
        id: 'pickup_drop',
        type: 'radio',
        target: 'kb',
        required: true,
        label: 'Do you offer Pickup & Drop for service?',
        options: [
          { value: 'free', label: 'Yes — Free pickup & drop' },
          { value: 'paid_or_areas', label: 'Yes — Select areas / nominal charge' },
          { value: 'no', label: 'No — customer brings vehicle to workshop' }
        ]
      },
      {
        id: 'pickup_areas_note',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Pickup & drop areas / charges (if applicable)',
        placeholder: 'e.g. Free within 5 km of workshop; ₹150 beyond 5 km'
      },
      {
        id: 'value_added_perks',
        type: 'multi',
        target: 'kb',
        required: false,
        label: 'Value-added workshop services (spoken only if selected)',
        options: [
          { value: 'express_bay', label: 'Express Service Bay (e.g. ₹100 extra, 60-min turnaround)' },
          { value: 'service_on_wheels', label: 'Service on Wheels / Doorstep service within radius' },
          { value: 'amc_pitch_3rd', label: 'Offer AMC pack ONLY to 3rd Free Service callers' }
        ],
        allowOther: true
      },
      {
        id: 'turnaround_time',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Typical service turnaround time',
        placeholder: 'e.g. Same-day delivery within 3–4 hours if booked before noon'
      },
      {
        id: 'booking_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How are service slots confirmed?',
        options: [
          { value: 'team_confirms', label: 'Agent notes preferred day/time — workshop team calls to confirm' },
          { value: 'sms_whatsapp', label: 'Request noted — confirmation sent by team' }
        ]
      }
    ]
  },

  'Paid Service': {
    subtitle: 'Convert due periodic maintenance reminders into workshop bookings while answering package & pickup questions via RAG.',
    showModelPricing: true,
    pricingLabel: 'Starting Paid Service Package Cost (Optional)',
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Vehicle Number', 'Last Service Date'],
    questions: [
      {
        id: 'paid_service_inclusions',
        type: 'multi',
        target: 'kb',
        required: true,
        label: 'What is included in a standard Paid Service?',
        options: [
          { value: 'engine_oil', label: 'Engine oil & filter change' },
          { value: 'multipoint_check', label: 'Full multi-point inspection' },
          { value: 'brakes_clutch', label: 'Brake, clutch & chain check/tuning' },
          { value: 'wash_polish', label: 'Vehicle washing & cleaning' },
          { value: 'ac_check', label: 'AC / cooling check' }
        ],
        allowOther: true
      },
      {
        id: 'service_offers',
        type: 'textarea',
        target: 'kb',
        required: false,
        label: 'Any active Paid Service discount or complimentary checkup? (optional)',
        placeholder: 'e.g. 10% off on labor + complimentary foam wash for bookings this week.'
      },
      {
        id: 'pickup_drop',
        type: 'radio',
        target: 'kb',
        required: true,
        label: 'Pickup & Drop availability',
        options: [
          { value: 'free', label: 'Free pickup & drop' },
          { value: 'paid_or_areas', label: 'Available in select areas / nominal fee' },
          { value: 'no', label: 'Not available' }
        ]
      },
      {
        id: 'pickup_areas_note',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Pickup & drop zones / fee details (optional)',
        placeholder: 'e.g. ₹199 pickup-drop across city limits'
      },
      {
        id: 'booking_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How are workshop bookings confirmed?',
        options: [
          { value: 'team_confirms', label: 'Agent notes preferred day — service advisor calls to confirm' },
          { value: 'message_confirms', label: 'Request logged — team confirms slot' }
        ]
      },
      {
        id: 'discovery_mode',
        type: 'radio',
        target: 'script',
        required: false,
        label: 'How should the agent open the paid service pitch?',
        options: [
          { value: 'health_discovery', label: 'Ask "How is the vehicle running?" first, then match 1 value point + honest estimate line (Recommended)' },
          { value: 'direct_reminder', label: 'Remind service is due directly and invite for a slot' }
        ]
      }
    ]
  },

  'Service-Offer': {
    subtitle: 'Promote workshop carnivals, seasonal service discounts, free wash/checkups & AMC offers alongside due service reminders.',
    showModelPricing: false,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Service Due Date', 'Offer Name'],
    questions: [
      {
        id: 'service_offer_types',
        type: 'multi',
        target: 'both',
        required: true,
        label: 'Which workshop service offers are active?',
        options: [
          { value: 'labour_discount', label: '% discount on Paid Service labour' },
          { value: 'free_wash_nitrogen', label: 'Free full wash & tyre nitrogen' },
          { value: 'paint_protection', label: '% off Paint Protection / Detailing' },
          { value: 'amc_discount', label: 'Up to ₹X off AMC / Joyride enrollment or renewal' },
          { value: 'free_checkup', label: 'Free multi-point seasonal health checkup' }
        ],
        allowOther: true
      },
      {
        id: 'service_offer_details',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'Exact service offer rules (what is discounted vs excluded)',
        help: 'Stored in Knowledge Base so the agent explains labour vs spare parts accurately without inventing figures.',
        placeholder: 'e.g. 25% off on paid service labour only (parts billed separately as per advisor estimate) + free wash & nitrogen.'
      },
      {
        id: 'service_offer_validity',
        type: 'text',
        target: 'both',
        required: true,
        label: 'Offer deadline / last valid date',
        placeholder: 'e.g. Valid till 31 October — never extend or promise after last date'
      },
      {
        id: 'workshop_perks',
        type: 'multi',
        target: 'kb',
        required: false,
        label: 'Optional workshop perks',
        options: [
          { value: 'express_bay', label: 'Express bay convenience' },
          { value: 'pickup_drop', label: 'Pickup & drop (subject to area confirmation)' }
        ]
      }
    ]
  },

  'Service-Lost customer': {
    subtitle: 'Win back dormant service customers with genuine-parts assurance, comeback offers, and convenient pickup.',
    showModelPricing: false,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Vehicle Number', 'Last Service Date'],
    questions: [
      {
        id: 'dormancy_window',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How long since their last authorized workshop visit?',
        options: [
          { value: '6_months', label: '6+ months' },
          { value: '12_months', label: '12+ months' },
          { value: 'out_of_warranty', label: 'Out-of-warranty vehicles' }
        ]
      },
      {
        id: 'comeback_offer',
        type: 'textarea',
        target: 'both',
        required: true,
        label: 'Special comeback / win-back offer',
        placeholder: 'e.g. Free 30-point health checkup + free wash + 15% discount on service labor.'
      },
      {
        id: 'authorized_benefits',
        type: 'multi',
        target: 'kb',
        required: true,
        label: 'Authorized workshop benefits over local garages',
        options: [
          { value: 'genuine_parts', label: '100% genuine OEM parts with warranty' },
          { value: 'trained_techs', label: 'OEM-certified technicians & diagnostics' },
          { value: 'resale_value', label: 'Verified service history boosts resale value' },
          { value: 'pickup_drop', label: 'Doorstep pickup & drop convenience' }
        ]
      },
      {
        id: 'sold_or_serviced_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'If customer already sold the vehicle or just serviced elsewhere',
        options: [
          { value: 'note_and_close', label: 'Note status politely and close immediately' },
          { value: 'note_next_due', label: 'Ask when next service is due / note sold status, then close' }
        ]
      }
    ]
  },

  'Service-Feedback': {
    subtitle: 'Run post-service CSI calls, catch unresolved workshop complaints early, and trigger manager callbacks.',
    showModelPricing: false,
    isFeedback: true,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Service Date', 'Service Advisor'],
    questions: [
      {
        id: 'call_timing',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'When is this post-service call placed?',
        options: [
          { value: '24_48h', label: 'Within 24–48 hours of vehicle delivery' },
          { value: '3_7d', label: '3–7 days after service' }
        ]
      },
      {
        id: 'feedback_questions',
        type: 'feedback_builder',
        target: 'script',
        required: true,
        label: 'Service feedback questions to ask on the call',
        help: 'Customize Rating, Yes/No, Multiple Choice, and Open-Ended questions. Use "+ Add Answer / Reply Guide" only if a question needs a specific policy or remedy.'
      },
      {
        id: 'recheck_offer',
        type: 'radio',
        target: 'kb',
        required: true,
        label: 'If the vehicle issue is not fully fixed, can we offer a priority re-check?',
        options: [
          { value: 'free_recheck', label: 'Yes — free priority re-inspection at workshop' },
          { value: 'manager_callback', label: 'Service Manager calls back to arrange resolution' }
        ]
      },
      {
        id: 'escalation_sla',
        type: 'text',
        target: 'script',
        required: true,
        label: 'Manager callback timeline for unhappy customers',
        placeholder: 'e.g. Service Manager calls within 2–4 hours'
      },
      {
        id: 'mention_oem_survey',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Mention upcoming OEM CSI rating call/SMS?',
        options: [
          { value: 'yes', label: 'Yes — request positive rating if satisfied' },
          { value: 'no', label: 'No — internal quality check only' }
        ]
      },
      {
        id: 'feedback_safety_and_recovery',
        type: 'multi',
        target: 'script',
        required: false,
        label: 'Safety & wrong-person recovery safeguards',
        options: [
          { value: 'safety_escalation', label: 'Warn caller not to drive on brake/steering/smoke/fuel leak & escalate urgent to Service Manager' },
          { value: 'driver_family_check', label: 'If caller says "not serviced", ask once if family/driver took vehicle before closing' }
        ]
      }
    ]
  },

  'Annual Maintenance': {
    subtitle: 'Sell or renew Annual Maintenance Contracts (AMC) using RAG plan comparisons & cost-savings facts.',
    showModelPricing: false,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Vehicle Number'],
    questions: [
      {
        id: 'amc_plans',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'AMC Plans, Duration & Pricing (or write "Team confirms pricing")',
        placeholder: 'e.g. Silver 1-Year AMC (₹2,999 — 2 services + free wash); Gold 2-Year AMC (₹5,499 — 4 services + RSA + priority bay).'
      },
      {
        id: 'amc_coverage_exclusions',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'What AMC covers & excludes',
        placeholder: 'e.g. Covers periodic labor, oil, filters, washing; excludes accidental repairs, tyres, and battery.'
      },
      {
        id: 'amc_savings',
        type: 'text',
        target: 'both',
        required: true,
        label: 'Main cost-saving benefit for the customer',
        placeholder: 'e.g. Saves up to 25% compared to individual paid services + protects against labor price hikes'
      },
      {
        id: 'amc_eligibility',
        type: 'text',
        target: 'kb',
        required: false,
        label: 'Vehicle age / km eligibility (optional)',
        placeholder: 'e.g. Available for vehicles up to 5 years old'
      },
      {
        id: 'amc_cta',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How does the customer purchase or renew AMC?',
        options: [
          { value: 'advisor_callback', label: 'Advisor calls back to activate / share details' },
          { value: 'workshop_visit', label: 'Visit workshop to learn more & activate' }
        ]
      },
      {
        id: 'amc_strict_accuracy',
        type: 'checkbox',
        target: 'script',
        required: false,
        label: 'Enforce strict accuracy wording ("Up to X% on labour/oil only — never claim parts or whole service is free")'
      }
    ]
  },

  'Insurance Renewal': {
    subtitle: 'Renew expiring motor policies before lapse, highlight dealer cashless claims & NCB, and trigger quote callbacks.',
    showModelPricing: false,
    defaultColumns: ['Customer Name', 'Mobile Number', 'Vehicle Model', 'Vehicle Number', 'Policy Expiry Date'],
    questions: [
      {
        id: 'policy_status',
        type: 'radio',
        target: 'both',
        required: true,
        label: 'Which customers are in this campaign?',
        options: [
          { value: 'expiring_soon', label: 'Expiring within 30–45 days' },
          { value: 'already_expired', label: 'Already expired (needs inspection)' },
          { value: 'both', label: 'Mix of expiring soon & expired policies' }
        ]
      },
      {
        id: 'partner_insurers',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'Partner insurers & dealer cashless claim benefits',
        placeholder: 'e.g. Cashless tie-ups with ICICI Lombard, HDFC Ergo, Bajaj Allianz, Tata AIG; 100% cashless repairs & genuine parts at our workshop.'
      },
      {
        id: 'insurance_addons',
        type: 'multi',
        target: 'kb',
        required: true,
        label: 'Add-on covers the agent can explain if asked',
        options: [
          { value: 'zero_dep', label: 'Zero Depreciation (Bumper-to-Bumper)' },
          { value: 'engine_protect', label: 'Engine & Gearbox Protect' },
          { value: 'rti', label: 'Return to Invoice (RTI)' },
          { value: 'rsa', label: '24x7 Roadside Assistance' },
          { value: 'consumables', label: 'Consumables Cover' }
        ]
      },
      {
        id: 'quote_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'How should the agent handle premium quotes?',
        options: [
          { value: 'team_sends_quote', label: 'Never guess premium — confirm NCB/add-ons and have team send exact quote' },
          { value: 'sheet_quote', label: 'Share premium only if provided in campaign sheet; otherwise team confirms' }
        ]
      },
      {
        id: 'quote_capture_fields',
        type: 'multi',
        target: 'script',
        required: true,
        label: 'Details to confirm for renewal quote',
        options: [
          { value: 'expiry_date', label: 'Confirm policy expiry date' },
          { value: 'ncb_claim', label: 'Any claim taken last year (NCB check)' },
          { value: 'addons', label: 'Preferred add-ons (Zero-Dep / Engine Protect)' },
          { value: 'callback_time', label: 'Best time for insurance desk callback' }
        ]
      }
    ]
  },

  'Inbound Helpline / Reception': {
    subtitle: 'Answer incoming customer calls across sales, service booking, job status, spare parts, complaints & safety emergencies.',
    showModelPricing: true,
    pricingLabel: 'Starting Showroom Price (Optional)',
    defaultColumns: ['Customer Name', 'Mobile Number'],
    questions: [
      {
        id: 'inbound_departments',
        type: 'multi',
        target: 'script',
        required: true,
        label: 'Which caller needs should this inbound desk handle?',
        options: [
          { value: 'service_booking', label: 'Service appointments, regular cost & delay doubts' },
          { value: 'new_sales', label: 'New vehicle enquiries, model lineup, exchange & test rides' },
          { value: 'complaints', label: 'Service/delivery complaints & repeat-problem escalation' },
          { value: 'safety_breakdown', label: 'Breakdown, accident & urgent safety emergencies' },
          { value: 'spare_parts', label: 'Genuine spare parts & accessories availability requests' },
          { value: 'finance_insurance_docs', label: 'Finance/EMI, Insurance claims, RC/Invoice/Lost key' }
        ]
      },
      {
        id: 'safety_emergency_rule',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Breakdown / Safety emergency priority rule',
        options: [
          { value: 'safety_first', label: 'Ask if safe first (advise 112 on injury; do not ride on brake/leak/smoke) & mark urgent for Service Team' },
          { value: 'standard_callback', label: 'Note location & issue and request urgent callback' }
        ]
      },
      {
        id: 'live_status_policy',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Live workshop status & stock checks',
        options: [
          { value: 'no_live_status', label: 'No live job-card lookup — collect vehicle/job details and trigger Service Team callback (never guess "ready")' },
          { value: 'kb_and_team', label: 'Answer general warranty/program FAQs from KB and defer live status/stock to team' }
        ]
      },
      {
        id: 'warranty_and_support_kb',
        type: 'textarea',
        target: 'kb',
        required: false,
        label: 'OEM warranty, Roadside Assistance (RSA) & required documents (KB)',
        placeholder: 'e.g. Standard 5-year warranty on bikes/scooters; RSA available via enrollment; bring RC, ID, or Driving Licence for test ride.'
      }
    ]
  },

  'Other': {
    subtitle: 'Custom campaign intake — define the exact call direction, purpose, facts, and RAG knowledge.',
    showModelPricing: true,
    pricingLabel: 'Item / Service Price (Optional)',
    defaultColumns: ['Customer Name', 'Mobile Number'],
    questions: [
      {
        id: 'custom_direction',
        type: 'radio',
        target: 'script',
        required: true,
        label: 'Call Direction',
        options: [
          { value: 'outbound', label: 'Outbound — agent calls customers' },
          { value: 'inbound', label: 'Inbound — customers call the agent' }
        ]
      },
      {
        id: 'custom_purpose',
        type: 'textarea',
        target: 'script',
        required: true,
        label: 'Why is the agent calling / why do customers call?',
        placeholder: 'e.g. Inviting existing customers to a monsoon free checkup camp and accessories showcase.'
      },
      {
        id: 'custom_facts',
        type: 'textarea',
        target: 'kb',
        required: true,
        label: 'Key facts, offers, dates & policies for this campaign',
        placeholder: 'e.g. Free 20-point monsoon checkup on Saturday & Sunday; 15% off wiper blades & batteries.'
      },
      {
        id: 'custom_cta',
        type: 'text',
        target: 'script',
        required: true,
        label: 'What is the desired outcome / next step?',
        placeholder: 'e.g. Confirm whether customer will visit on Saturday or Sunday'
      }
    ]
  }
};

const AUTOMOTIVE_VARIABLE_LIBRARY = [
  // Vehicle Details
  {
    key: 'vehicle_model',
    label: 'Vehicle Model',
    category: 'Vehicle',
    sampleValue: 'Hyundai Creta',
    usageHint: 'Reference the exact vehicle model in the pitch/service check and call search_knowledge_base for its matching details.',
    fallbackText: 'your vehicle'
  },
  {
    key: 'vehicle_variant',
    label: 'Vehicle Variant / Trim',
    category: 'Vehicle',
    sampleValue: 'SX(O) Automatic',
    usageHint: 'Mention the exact variant when confirming stock, features, or quote.',
    fallbackText: 'preferred variant'
  },
  {
    key: 'vehicle_registration_number',
    label: 'Vehicle Reg. No.',
    category: 'Vehicle',
    sampleValue: 'MH12AB1234',
    usageHint: 'Confirm the vehicle registration number smoothly so the customer knows which vehicle the call is about.',
    fallbackText: 'your registered vehicle'
  },
  {
    key: 'fuel_type',
    label: 'Fuel Type',
    category: 'Vehicle',
    sampleValue: 'Petrol / CNG / EV',
    usageHint: 'Use Fuel Type to tailor variant, mileage, or servicing recommendations.',
    fallbackText: 'preferred fuel option'
  },
  {
    key: 'existing_vehicle',
    label: 'Existing / Exchange Vehicle',
    category: 'Vehicle',
    sampleValue: 'Maruti Swift 2020',
    usageHint: 'Mention exchange evaluation if upgrading from their current vehicle.',
    fallbackText: 'existing vehicle'
  },
  {
    key: 'chassis_last_4',
    label: 'Chassis / VIN (Last 4)',
    category: 'Vehicle',
    sampleValue: '4821',
    usageHint: 'Use only if customer asks for exact vehicle verification.',
    fallbackText: 'vehicle record'
  },

  // Service, Workshop & AMC
  {
    key: 'service_type',
    label: 'Service Type',
    category: 'Service',
    sampleValue: '1st Free Service',
    usageHint: 'Specify which service is due (1st Free Service, Paid Service, etc.) early in the call.',
    fallbackText: 'periodic service'
  },
  {
    key: 'service_due_date',
    label: 'Service Due Date',
    category: 'Service',
    sampleValue: 'Saturday, 25 Dec',
    usageHint: 'Remind the customer when their service is due and suggest booking a slot before that date.',
    fallbackText: 'this week'
  },
  {
    key: 'last_service_date',
    label: 'Last Service Date',
    category: 'Service',
    sampleValue: '14 Jun 2026',
    usageHint: 'Use gently if reminding dormant/lost customers how long it has been since their last visit.',
    fallbackText: 'your last service'
  },
  {
    key: 'odometer_km',
    label: 'Odometer / KM Reading',
    category: 'Service',
    sampleValue: '18,500 km',
    usageHint: 'Reference mileage to explain why scheduled maintenance is important.',
    fallbackText: 'scheduled interval'
  },
  {
    key: 'amc_plan_name',
    label: 'AMC / Shield Plan Name',
    category: 'Service',
    sampleValue: '2-Year Care Pack',
    usageHint: 'Reference the AMC/extended plan benefits via Knowledge Base if asked.',
    fallbackText: 'maintenance plan'
  },
  {
    key: 'warranty_expiry_date',
    label: 'Warranty Expiry Date',
    category: 'Service',
    sampleValue: '31 Jan 2027',
    usageHint: 'Alert customer politely about upcoming warranty expiry.',
    fallbackText: 'warranty period'
  },

  // Sales, Enquiry & Booking
  {
    key: 'interested_model',
    label: 'Interested Model',
    category: 'Sales',
    sampleValue: 'Splendor Plus',
    usageHint: 'Personalize Turn 1 around the exact model the lead inquired about and pitch matching showroom offers/test drive.',
    fallbackText: 'which model you are looking for'
  },
  {
    key: 'lead_source',
    label: 'Enquiry Source',
    category: 'Sales',
    sampleValue: 'Website Enquiry',
    usageHint: 'Acknowledge where they enquired (Website, Walk-in, Meta/Google ad) to sound relevant and warm.',
    fallbackText: 'your recent enquiry'
  },
  {
    key: 'budget_range',
    label: 'Budget / EMI Comfort',
    category: 'Sales',
    sampleValue: '8 to 10 Lakhs',
    usageHint: 'Use quietly to steer model suggestions without quoting unapproved prices.',
    fallbackText: 'comfortable budget'
  },
  {
    key: 'offer_name',
    label: 'Applicable Offer / Scheme',
    category: 'Sales',
    sampleValue: 'Festive Exchange Bonus',
    usageHint: 'Highlight the active scheme and retrieve verified offer rules via search_knowledge_base.',
    fallbackText: 'current showroom offers'
  },
  {
    key: 'booking_id',
    label: 'Booking Reference / Order ID',
    category: 'Sales',
    sampleValue: 'BK-4092',
    usageHint: 'Reference booking ID only for verification if customer asks.',
    fallbackText: 'your booking'
  },
  {
    key: 'expected_delivery_date',
    label: 'Expected Delivery Date',
    category: 'Sales',
    sampleValue: '28 Dec 2026',
    usageHint: 'Confirm delivery date / status smoothly during follow-up.',
    fallbackText: 'delivery schedule'
  },

  // Insurance & Finance
  {
    key: 'policy_expiry_date',
    label: 'Policy Expiry Date',
    category: 'Insurance',
    sampleValue: '20 Dec 2026',
    usageHint: 'State exact policy expiry date clearly so they renew before lapse/inspection.',
    fallbackText: 'upcoming expiry'
  },
  {
    key: 'previous_insurer',
    label: 'Previous Insurer',
    category: 'Insurance',
    sampleValue: 'HDFC Ergo',
    usageHint: 'Reference existing insurer only for renewal comparison.',
    fallbackText: 'existing policy'
  },
  {
    key: 'idv_amount',
    label: 'IDV Value',
    category: 'Insurance',
    sampleValue: '₹6,40,000',
    usageHint: 'Share IDV only when provided in active call context.',
    fallbackText: 'standard IDV'
  },
  {
    key: 'renewal_premium',
    label: 'Renewal Quote',
    category: 'Insurance',
    sampleValue: '₹14,200',
    usageHint: 'Quote ONLY if non-empty in call context and quote_rule allows; otherwise insurance team confirms.',
    fallbackText: 'exact renewal quote from team'
  },

  // Feedback, Advisor & Location
  {
    key: 'visit_date',
    label: 'Visit / Delivery Date',
    category: 'Feedback & Location',
    sampleValue: '10 Dec 2026',
    usageHint: 'Reference recent visit/delivery date when asking for feedback.',
    fallbackText: 'your recent visit'
  },
  {
    key: 'advisor_name',
    label: 'Advisor / Executive Name',
    category: 'Feedback & Location',
    sampleValue: 'Rahul Verma',
    usageHint: 'Mention assigned advisor name if helpful for continuity or feedback.',
    fallbackText: 'our team advisor'
  },
  {
    key: 'branch_name',
    label: 'Dealership Branch',
    category: 'Feedback & Location',
    sampleValue: 'Station Road Branch',
    usageHint: 'Reference customer preferred branch when confirming visits/slots.',
    fallbackText: 'our dealership branch'
  },
  {
    key: 'city',
    label: 'City / Area',
    category: 'Feedback & Location',
    sampleValue: 'Pune',
    usageHint: 'Suggest the closest dealership branch based on City.',
    fallbackText: 'your nearby branch'
  }
];

const USE_CASE_VARIABLE_DEFAULTS = {
  'Sales-Cold calling': ['interested_model', 'city', 'existing_vehicle'],
  'Sales-offer': ['interested_model', 'offer_name', 'city'],
  'Sales-lead inquiry': ['interested_model', 'vehicle_variant', 'lead_source', 'city'],
  'Sales-Feedback': ['vehicle_model', 'visit_date', 'advisor_name', 'branch_name'],
  'Sales-Lost leads': ['interested_model', 'lead_source', 'offer_name', 'advisor_name'],
  'Free Service': ['vehicle_model', 'service_type', 'service_due_date', 'vehicle_registration_number'],
  'Paid Service': ['vehicle_model', 'service_type', 'service_due_date', 'vehicle_registration_number', 'odometer_km'],
  'Service-Offer': ['vehicle_model', 'service_due_date', 'offer_name'],
  'Service-Lost customer': ['vehicle_model', 'last_service_date', 'vehicle_registration_number', 'branch_name'],
  'Service-Feedback': ['vehicle_model', 'service_type', 'visit_date', 'advisor_name'],
  'Annual Maintenance': ['vehicle_model', 'amc_plan_name', 'warranty_expiry_date', 'vehicle_registration_number'],
  'Insurance Renewal': ['vehicle_model', 'vehicle_registration_number', 'policy_expiry_date', 'previous_insurer'],
  'Inbound Helpline / Reception': ['vehicle_model', 'city'],
  'Other': ['city', 'vehicle_model']
};

function normalizeVariableKey(raw) {
  return String(raw || '')
    .replace(/[{}]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 60);
}

function getDefaultVariablesForUseCase(useCase) {
  const keys = USE_CASE_VARIABLE_DEFAULTS[useCase] || USE_CASE_VARIABLE_DEFAULTS.Other;
  const byKey = new Map(AUTOMOTIVE_VARIABLE_LIBRARY.map(v => [v.key, v]));
  return keys
    .map(k => byKey.get(k))
    .filter(Boolean)
    .map(v => ({
      key: v.key,
      label: v.label,
      category: v.category,
      sampleValue: v.sampleValue,
      usageHint: v.usageHint,
      fallbackText: v.fallbackText,
      useInGreeting: false
    }));
}

const DEFAULT_FLOW_BY_USE_CASE = {
  'Sales-Cold calling': [
    {
      id: 'step_1',
      title: 'Introduce Hook & Discovery',
      goal: 'Acknowledge permission, share dealership value hook cleanly, and ask one open need question.',
      sayHint: 'क्या आप नई गाड़ी खरीदने या एक्सचेंज करने का विचार कर रहे हैं?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Pitch Core USPs & Search KB',
      goal: 'Share matching stock, exchange, or finance highlights without guessing unapproved prices.',
      sayHint: 'शोरूम पर एक्सचेंज और आसान फाइनेंस सुविधा उपलब्ध है।',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Invite for Test Drive / Showroom Visit',
      goal: 'Bridge naturally to visiting the showroom or taking a test ride.',
      sayHint: 'एक बार टेस्ट राइड लेने से सही फैसला करना आसान होगा, क्या आप देखना चाहेंगे?',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_4',
      title: 'Confirm Visit Day & Slot',
      goal: 'Collect preferred day first, then time window in the next turn, and close cleanly.',
      sayHint: 'किस दिन शोरूम आना आपके लिए सही रहेगा?',
      onRefusal: 'close_polite'
    }
  ],
  'Sales-offer': [
    {
      id: 'step_1',
      title: 'Share Active Dealership Offer',
      goal: 'Present the current festival/exchange/cash scheme clearly without inventing unlisted figures.',
      sayHint: 'इस महीने हमारे शोरूम पर खास फेस्टिव एक्सचेंज और आसान डाउन पेमेंट स्कीम चल रही है।',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Qualify Model & Exchange Need',
      goal: 'Confirm which model interests the caller or check via Knowledge Base for active variant availability.',
      sayHint: 'आप किस मॉडल के बारे में जानना पसंद करेंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Invite for Test Ride / Quotation',
      goal: 'Bridge to showroom visit so the sales advisor can share exact personalized pricing.',
      sayHint: 'शोरूम विजिट पर टीम आपको सटीक कोटेशन दे पाएगी, क्या आप कल आना चाहेंगे?',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_4',
      title: 'Lock Preferred Day & Close',
      goal: 'Confirm preferred day/time slot and state the team will confirm before ending cleanly.',
      sayHint: 'मैं आपका समय नोट कर लेती हूँ, हमारी टीम आपको कन्फर्म करेगी।',
      onRefusal: 'close_polite'
    }
  ],
  'Sales-lead inquiry': [
    {
      id: 'step_1',
      title: 'Explain Enquired Model Benefits',
      goal: 'Reference Interested Model from Active Call Context, share relevant highlights in one complete turn, and check interest.',
      sayHint: 'आपकी इंक्वायरी के अनुसार इस मॉडल में बढ़िया माइलेज और सेफ्टी फीचर्स हैं, क्या आप इसे लेने की सोच रहे हैं?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Test Drive / Demo Bridge',
      goal: 'Explain why experiencing the vehicle in person helps, and ask if they would like a test drive (do not ask day yet).',
      sayHint: 'गाड़ी चलाने का अनुभव सुनने से बेहतर होता है, क्या आप टेस्ट ड्राइव लेना पसंद करेंगे?',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_3',
      title: 'Targeted Discovery (Timeline / Exchange)',
      goal: 'Ask only the needed qualifier (buying timeline or old vehicle exchange) briefly.',
      sayHint: 'क्या आप पुरानी गाड़ी एक्सचेंज करना चाहेंगे?',
      onRefusal: 'next_step'
    },
    {
      id: 'step_4',
      title: 'Ask Visit Day, Then Time & Close',
      goal: 'Capture day first, time window in the following turn, read back cleanly, and trigger end_call.',
      sayHint: 'किस दिन शोरूम आना आपके लिए सुविधाजनक रहेगा?',
      onRefusal: 'close_polite'
    }
  ],
  'Sales-Feedback': [
    {
      id: 'step_1',
      title: 'Confirm Delivery & Overall Rating',
      goal: 'Ask the overall showroom/delivery rating concisely.',
      sayHint: 'आपकी डिलीवरी का अनुभव कैसा रहा, पांच में से क्या रेटिंग देंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Check Delivery Commitment',
      goal: 'Verify timely delivery and complete document/vehicle explanation.',
      sayHint: 'क्या गाड़ी तय समय पर और पूरी जानकारी के साथ मिली?',
      onRefusal: 'next_step'
    },
    {
      id: 'step_3',
      title: 'Handle Low Score or Open Suggestion',
      goal: 'If rating is 3 or below apologize sincerely and assure Manager callback; otherwise ask for any brief suggestion and close.',
      sayHint: 'हमारे लिए कोई सुझाव हो तो जरूर बताइए।',
      onRefusal: 'close_polite'
    }
  ],
  'Sales-Lost leads': [
    {
      id: 'step_1',
      title: 'Polite Re-Check on Buying Status',
      goal: 'Acknowledge their earlier enquiry warmly and check if they already purchased or are still deciding.',
      sayHint: 'क्या आपने नई गाड़ी ले ली है या अभी प्लान कर रहे हैं?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Understand Hesitation & Pitch Fresh Hook',
      goal: 'Ask gently what held them back, offer one helpful update (ready stock / finance / exchange), and avoid arguing.',
      sayHint: 'शोरूम पर अभी बेहतर फाइनेंस और एक्सचेंज विकल्प उपलब्ध हैं, क्या हमारे एडवाइजर बात करें?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Note Callback / Visit or Polite Exit',
      goal: 'Capture callback preference cleanly or congratulate warmly if already bought elsewhere.',
      sayHint: 'ठीक है सर, आपकी जानकारी नोट कर ली है, धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Free Service': [
    {
      id: 'step_1',
      title: 'Confirm Vehicle & Free Service Due',
      goal: 'State Vehicle Model & Service Type from Call Context (1st/2nd/3rd Free) and confirm booking interest.',
      sayHint: 'आपकी गाड़ी की फ्री सर्विस ड्यू है, क्या इस हफ्ते स्लॉट नोट कर लें?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Share Service Value & Check Timing/Coupon',
      goal: 'Highlight free labor / warranty validity benefits, and ask preferred visit day.',
      sayHint: 'समय पर फ्री सर्विस से वारंटी सुरक्षित रहती है, किस दिन आना ठीक रहेगा?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Offer Pickup/Drop & Confirm Time Slot',
      goal: 'Offer doorstep pickup/drop if configured and confirm morning/afternoon time window.',
      sayHint: 'सुबह या दोपहर में किस समय आना सुविधाजनक रहेगा?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_4',
      title: 'Confirm Request Noted & Close',
      goal: 'Read back chosen day/time, confirm workshop team will confirm, and end call politely.',
      sayHint: 'आपका समय नोट कर लिया है, वर्कशॉप टीम आपको कॉल करके कन्फर्म करेगी।',
      onRefusal: 'close_polite'
    }
  ],
  'Paid Service': [
    {
      id: 'step_1',
      title: 'Remind Due Service & Check Vehicle Condition',
      goal: 'Reference Vehicle Model, state regular periodic service is due, and ask how the vehicle is running first (discovery).',
      sayHint: 'आपकी गाड़ी की नियमित सर्विस का समय हो गया है, वैसे अभी गाड़ी कैसी चल रही है?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Match Value Benefit & Honest Cost Line',
      goal: 'Acknowledge their exact vehicle feedback, pick ONE matching benefit (engine oil, mileage, safety, genuine parts), state workshop shares estimate before work, and ask preferred day.',
      sayHint: 'समय पर ऑयल और फिल्टर बदलने से इंजन सुरक्षित रहता है और वर्कशॉप काम से पहले खर्च बता देता है, किस दिन आना ठीक रहेगा?',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_3',
      title: 'Lock Preferred Day (or Time if Enabled)',
      goal: 'Collect preferred day (never suggest days or times ahead of the caller), then proceed to branch/close.',
      sayHint: 'किस दिन वर्कशॉप आ पाएंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_4',
      title: 'Noted & Workshop Location Close',
      goal: 'State request is noted for workshop team confirmation, share branch address concisely, and trigger end_call.',
      sayHint: 'आपकी रिक्वेस्ट नोट कर ली है, वर्कशॉप टीम कन्फर्म करेगी।',
      onRefusal: 'close_polite'
    }
  ],
  'Service-Offer': [
    {
      id: 'step_1',
      title: 'Remind Service Due + Active Workshop Offer',
      goal: 'Combine the due service date with active labour/wash/checkup offers and their strict validity deadline in one warm turn.',
      sayHint: 'आपकी गाड़ी की सर्विस ड्यू है और अभी हमारे वर्कशॉप पर खास सर्विस ऑफर चल रहा है, क्या इस हफ्ते आना चाहेंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Clarify Offer Scope & Answer Doubts',
      goal: 'Explain via Knowledge Base that labour/package discounts apply per terms while spare parts depend on advisor estimate.',
      sayHint: 'यह छूट लेबर और मेंटेनेंस पर है, पार्ट्स का सही अनुमान एडवाइजर गाड़ी देखकर बताएंगे।',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_3',
      title: 'Lock Preferred Day Within Offer Window',
      goal: 'Capture preferred visit day cleanly (and add secondary perks if relevant) without promising unlisted extensions.',
      sayHint: 'ऑफर खत्म होने से पहले किस दिन आना सुविधाजनक रहेगा?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_4',
      title: 'Confirm Request Noted & Clean Close',
      goal: 'Read back chosen day concisely, state workshop team confirms slot, and trigger end_call.',
      sayHint: 'आपका स्लॉट नोट कर लिया है, टीम कन्फर्म करेगी, धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Service-Lost customer': [
    {
      id: 'step_1',
      title: 'Check Since Last Visit & Care Check',
      goal: 'Politely reference Last Service Date (no year if old) and ask how the vehicle is running.',
      sayHint: 'काफी समय से आपकी गाड़ी वर्कशॉप नहीं आई, अभी गाड़ी कैसी चल रही है?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Listen & Offer Comeback Value',
      goal: 'Acknowledge any past concern or local service switch without blaming; highlight free multi-point checkup or pickup.',
      sayHint: 'हम फ्री चेकअप और पिकअप के साथ सर्विस दे रहे हैं, क्या इस हफ्ते चेकअप बुक करें?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Capture Day/Callback & Close',
      goal: 'Note preferred day or manager callback cleanly and close.',
      sayHint: 'आपका समय नोट कर लिया है, धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Service-Feedback': [
    {
      id: 'step_1',
      title: 'Ask Overall Service Rating',
      goal: 'Reference recent service visit and ask overall satisfaction rating clearly.',
      sayHint: 'हाल की सर्विस का अनुभव कैसा रहा, पांच में से क्या नंबर देंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Verify Issue Resolution & Washing/Billing',
      goal: 'Check whether main concern was resolved and ask about washing/advisor communication.',
      sayHint: 'क्या आपकी गाड़ी की मुख्य समस्या पूरी तरह ठीक हो गई?',
      onRefusal: 'next_step'
    },
    {
      id: 'step_3',
      title: 'Escalate Low Rating or Capture Suggestion',
      goal: 'If unresolved or low score, apologize and offer priority manager callback/re-inspection; otherwise thank warmly and close.',
      sayHint: 'आपका कीमती फीडबैक देने के लिए बहुत धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Annual Maintenance': [
    {
      id: 'step_1',
      title: 'Alert on AMC / Extended Care Plan',
      goal: 'Explain upcoming warranty/AMC milestone and how AMC protects against rising labor/parts cost.',
      sayHint: 'एनुअल मेंटेनेंस प्लान से आपकी सर्विस खर्च काफी बचता है, क्या इसकी जानकारी सुनेंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Share Inclusions via Knowledge Base',
      goal: 'Retrieve AMC inclusions using search_knowledge_base when asked without guessing custom quotes.',
      sayHint: 'इसमें तय सर्विसेज और प्राथमिकता अपॉइंटमेंट शामिल रहते हैं, क्या टीम आपको प्लान डिटेल भेजे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Confirm Team Callback & Close',
      goal: 'Note preferred callback time for the AMC advisor and close cleanly.',
      sayHint: 'एडवाइजर टीम आपसे आज संपर्क कर लेगी, धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Insurance Renewal': [
    {
      id: 'step_1',
      title: 'Remind Policy Expiry Urgency',
      goal: 'Mention Vehicle Model & Policy Expiry Date clearly and explain why timely renewal preserves NCB and avoids inspection.',
      sayHint: 'आपकी पॉलिसी जल्द एक्सपायर हो रही है, बिना इंस्पेक्शन रिन्यूअल के लिए क्या अभी जानकारी चेक कर लें?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Confirm Claim History & Preferred Add-Ons',
      goal: 'Ask about last year claims (for NCB check) and add-ons like Zero-Dep or Engine Protect via Knowledge Base.',
      sayHint: 'पिछले साल कोई क्लेम लिया था या नो क्लेम बोनस सुरक्षित है?',
      onRefusal: 'callback_option'
    },
    {
      id: 'step_3',
      title: 'Schedule Insurance Desk Callback & Close',
      goal: 'Never invent a premium quote unless allowed; book best callback time for insurance specialist.',
      sayHint: 'इंश्योरेंस टीम आपको सटीक कोटेशन के साथ कॉल करेगी, धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Inbound Helpline / Reception': [
    {
      id: 'step_1',
      title: 'Greet & Check Safety / Mood First',
      goal: 'Listen fully without interrupting; if breakdown/accident or safety hazard, verify safety immediately before anything else.',
      sayHint: 'बताइए, आपको किस काम में मदद चाहिए?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Answer Direct Questions from Knowledge Base',
      goal: 'Give real answers for hours, addresses, warranty, documents, or models from Knowledge Base; never hide behind callback when KB has the answer.',
      sayHint: '',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Capture Minimal Next-Step Details',
      goal: 'Ask one missing detail per turn for service booking, parts enquiry, complaint escalation, or sales follow-up without pivoting non-sales calls into a pitch.',
      sayHint: 'आपकी रिक्वेस्ट संबंधित टीम के लिए नोट कर लेती हूँ।',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_4',
      title: 'Summarize Action & Close Warmly',
      goal: 'Confirm team callback request once without inventing live status or booking confirmation, and trigger end_call.',
      sayHint: 'संबंधित टीम आपसे जल्द संपर्क करेगी, कॉल करने के लिए धन्यवाद।',
      onRefusal: 'close_polite'
    }
  ],
  'Other': [
    {
      id: 'step_1',
      title: 'State Campaign Purpose & Check Relevance',
      goal: 'Clearly share why the dealership is calling and ask one simple confirmation question.',
      sayHint: 'क्या आप इस विषय पर थोड़ा समय लेकर बात करना चाहेंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_2',
      title: 'Share Key Highlights / Answer Questions',
      goal: 'Use search_knowledge_base for detailed facts and respond briefly.',
      sayHint: 'क्या आप इसके लिए विजिट या कॉलबैक बुक करना पसंद करेंगे?',
      onRefusal: 'close_polite'
    },
    {
      id: 'step_3',
      title: 'Confirm Next Step & Close',
      goal: 'Record desired date/callback and end politely.',
      sayHint: 'धन्यवाद सर, हमारी टीम आपसे संपर्क करेगी।',
      onRefusal: 'close_polite'
    }
  ]
};

const BRANCH_PRESETS_BY_USE_CASE = {
  'Free Service': [
    { id: 'bp_free_3rd', kind: 'data_field', trigger: 'Service Type is 3rd Free Service', action: 'Mention complimentary multi-point & brake inspection before the final free coupon expires, then confirm slot.' },
    { id: 'bp_free_lowkm', kind: 'customer_reply', trigger: 'Customer says "gaadi bahut kam chali hai"', action: 'Explain calmly that oil & warranty depend on time or kilometers whichever comes first, then ask slot once.' },
    { id: 'bp_free_pickup', kind: 'customer_reply', trigger: 'Customer says "workshop door hai / time nahi hai"', action: 'Offer doorstep pickup & drop if enabled in facts; otherwise offer morning/weekend slot.' }
  ],
  'Paid Service': [
    { id: 'bp_paid_price', kind: 'customer_reply', trigger: 'Customer asks exact total service bill upfront', action: 'Search Knowledge Base for periodic rates if shared, or say Service Advisor will share exact estimate before work starts.' },
    { id: 'bp_paid_fine', kind: 'customer_reply', trigger: 'Customer says "gaadi bilkul thik chal rahi hai"', action: 'Explain preventive checks catch wear early and save bigger repair cost later, then re-ask slot once.' }
  ],
  'Sales-lead inquiry': [
    { id: 'bp_inq_price', kind: 'customer_reply', trigger: 'Customer asks exact on-road price before test drive', action: 'Check Knowledge Base first; if pricing is team-confirmed, share that advisor gives exact on-road breakup & invite for test drive.' },
    { id: 'bp_inq_exch', kind: 'customer_reply', trigger: 'Customer wants to exchange an old vehicle', action: 'Assure instant old-vehicle valuation at the showroom during their test drive visit.' }
  ],
  'Sales-offer': [
    { id: 'bp_off_valid', kind: 'customer_reply', trigger: 'Customer asks offer last date or terms', action: 'Call search_knowledge_base for offer validity & terms without inventing discounts.' }
  ],
  'Service-Offer': [
    { id: 'bp_svc_off_parts', kind: 'customer_reply', trigger: 'Customer asks if discount applies on spare parts', action: 'Clarify honestly from KB that discount applies per scheme (e.g. labour/wash), and advisor confirms spare parts estimate at workshop.' },
    { id: 'bp_svc_off_late', kind: 'customer_reply', trigger: 'Customer wants to visit after offer deadline', action: 'Book their preferred day without pressuring, and state honestly that carnival offer ends on the deadline.' }
  ],
  'Inbound Helpline / Reception': [
    { id: 'bp_inb_safety', kind: 'customer_reply', trigger: 'Breakdown, accident, smoke, fuel leak or brake failure', action: 'Ask if they are in a safe location first (advise emergency 112 if injured), tell them not to ride, and mark urgent for service team.' },
    { id: 'bp_inb_status', kind: 'customer_reply', trigger: 'Asks if vehicle in workshop is ready now', action: 'State honestly you have no live job-card status, take vehicle/job number once, and log urgent callback.' }
  ],
  'Insurance Renewal': [
    { id: 'bp_ins_already', kind: 'customer_reply', trigger: 'Customer says "insurance already renewed outside"', action: 'Thank politely, ask nothing further, and close immediately.' },
    { id: 'bp_ins_high', kind: 'customer_reply', trigger: 'Customer says renewal quote feels high', action: 'Offer dealer insurance desk review of NCB discount & cashless add-on options during callback.' }
  ]
};

const CONVERSATION_STYLES = [
  {
    value: 'adaptive_persuasive',
    label: 'Human & Persuasive',
    desc: 'Listens first, asks polite reason on soft No, convinces gently with benefits.'
  },
  {
    value: 'quick_direct',
    label: 'Quick & Direct',
    desc: 'Straight to slot or confirmation in 2–3 crisp turns.'
  },
  {
    value: 'caller_led',
    label: 'Caller-Led (Support)',
    desc: 'Follows what the caller asks first with zero push.'
  }
];

const REASON_DISCOVERY_BY_USE_CASE = {
  'Sales-Cold calling': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं सर, बस समझने के लिए पूछ रही थी — अभी किस वजह से विचार नहीं कर रहे?',
    englishReasonCheck: 'No problem at all — may I ask what makes this not the right fit right now?',
    notePlaceholder: 'e.g. Highlight lowest down-payment EMI or doorstep demo ride'
  },
  'Sales-offer': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं सर, क्या जान सकती हूँ अभी इस ऑफर में क्या कमी लगी?',
    englishReasonCheck: 'Completely fine — may I ask what feels missing in this dealership offer right now?',
    notePlaceholder: 'e.g. Mention loyalty exchange bonus valid only till this weekend'
  },
  'Sales-lead inquiry': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'समझ गई सर, आपने कुछ दिन पहले पूछताछ की थी — अभी किस वजह से फैसला रुका है?',
    englishReasonCheck: 'Understood — since you enquired recently, what is holding up your decision right now?',
    notePlaceholder: 'e.g. Ready stock available on popular colors; doorstep test drive free'
  },
  'Sales-Lost leads': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'समझ गई सर, बस सुधार के लिए पूछ रही हूँ — हमारे शोरूम में क्या कमी लगी?',
    englishReasonCheck: 'That makes sense — just so we improve, what held you back from moving ahead?',
    notePlaceholder: 'e.g. Offer senior manager priority callback & improved trade-in valuation'
  },
  'Free Service': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं सर, बस नोट करने के लिए पूछ रही थी — अभी फ्री सर्विस न कराने की क्या वजह है?',
    englishReasonCheck: 'No problem — just for our record, why are you holding off on this free service?',
    notePlaceholder: 'e.g. Mention complimentary pickup within 5 km & 60-minute express bay'
  },
  'Paid Service': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'बिल्कुल ठीक है सर, क्या जान सकती हूँ अभी सर्विस टालने की मुख्य वजह क्या है?',
    englishReasonCheck: 'Completely okay — may I know the main reason you want to wait on servicing?',
    notePlaceholder: 'e.g. Mention work estimate shared upfront + genuine OEM parts guarantee'
  },
  'Service-Offer': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं जी, क्या जान सकती हूँ अभी इस सर्विस ऑफर में क्या झिझक लग रही है?',
    englishReasonCheck: 'No worries at all — may I ask what makes you hesitant to visit during this offer?',
    notePlaceholder: 'e.g. Mention free full wash + nitrogen even for regular checkups till deadline'
  },
  'Service-Lost customer': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'समझ गई सर, बस सुधार के लिए पूछ रही हूँ — पिछली बार सर्विस में कोई दिक्कत आई थी क्या?',
    englishReasonCheck: 'Understood — just so we improve, did anything go wrong on your earlier visit?',
    notePlaceholder: 'e.g. Waive general inspection fee & arrange direct Service Manager call'
  },
  'Annual Maintenance': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं सर, बस समझने के लिए पूछ रही थी — इस मेंटेनेंस प्लान में क्या कमी लगी?',
    englishReasonCheck: 'No worries — may I ask what makes the maintenance plan feel unnecessary right now?',
    notePlaceholder: 'e.g. Locks parts & labor rate against inflation with free pickup benefit'
  },
  'Insurance Renewal': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'बिल्कुल ठीक है सर, बस रिकॉर्ड के लिए पूछ रही थी — रिन्यूअल टालने की क्या वजह है?',
    englishReasonCheck: 'No problem — just for our notes, what is keeping you from renewing right now?',
    notePlaceholder: 'e.g. Zero physical inspection & seamless cashless claim at dealership'
  },
  'Sales-Feedback': {
    defaultStyle: 'quick_direct',
    askReasonOnNo: false,
    hindiReasonCheck: 'कोई बात नहीं सर, बस सुधार के लिए पूछ रही हूँ — डिलीवरी में किस बात से असंतुष्ट थे?',
    englishReasonCheck: 'Thank you for sharing — could you tell me what felt off during your delivery experience?',
    notePlaceholder: 'e.g. Assure Showroom Manager follow-up within 24 hours on low scores'
  },
  'Service-Feedback': {
    defaultStyle: 'quick_direct',
    askReasonOnNo: false,
    hindiReasonCheck: 'कोई बात नहीं सर, बस सुधार के लिए पूछ रही हूँ — पिछली सर्विस में क्या कमी रह गई?',
    englishReasonCheck: 'Thank you for telling us — which part of your recent service felt incomplete?',
    notePlaceholder: 'e.g. Note issue calmly & escalate immediately to Works Manager if unresolved'
  },
  'Inbound Helpline / Reception': {
    defaultStyle: 'caller_led',
    askReasonOnNo: false,
    hindiReasonCheck: 'कोई बात नहीं जी, बस सही मदद के लिए पूछ रही हूँ — आपको किस काम में सहायता चाहिए?',
    englishReasonCheck: 'No problem at all — just so I help properly, which department or issue can I assist with?',
    notePlaceholder: 'e.g. Safety issues escalated immediately; never push sales on support calls'
  },
  'Other': {
    defaultStyle: 'adaptive_persuasive',
    askReasonOnNo: true,
    hindiReasonCheck: 'कोई बात नहीं सर, क्या जान सकती हूँ अभी किस वजह से ठीक नहीं लग रहा?',
    englishReasonCheck: 'No problem at all — may I ask what makes this not convenient right now?',
    notePlaceholder: 'e.g. Mention 5-year warranty, free inspection, or zero processing fee'
  }
};

const PERSUASION_TACTICS_LIBRARY = [
  // Sales-Cold calling
  {
    id: 'tactic_cold_no_plan',
    label: 'Already have a vehicle / No immediate plan → Offer future exchange valuation & scheme alerts',
    promptRule: 'If caller says they already own a vehicle or have no immediate plan: respect that calmly, mention free future exchange valuation when upgrading, and close warmly.',
    useCases: ['Sales-Cold calling']
  },
  {
    id: 'tactic_cold_budget_emi',
    label: 'Budget / Down payment feels tight → Highlight low EMI & exchange schemes',
    promptRule: 'If caller says budget or down payment feels tight: validate calmly, search KB for active finance/exchange schemes, and offer a zero-obligation advisor callback.',
    useCases: ['Sales-Cold calling']
  },
  {
    id: 'tactic_cold_busy_far',
    label: 'Too busy / Showroom is far → Offer quick callback or home demo ride',
    promptRule: 'If caller says showroom is far or they are busy: offer a convenient test-ride slot or brief callback from the dealership team without pushing.',
    useCases: ['Sales-Cold calling']
  },

  // Sales-offer
  {
    id: 'tactic_price',
    label: 'Discount / Offer feels low → Combine cash, exchange & loyalty schemes',
    promptRule: 'If caller feels the offer or price is not enough: validate calmly, search KB for stacked festive, exchange, and loyalty benefits, and invite for exact on-road quote.',
    useCases: ['Sales-offer', 'Other']
  },
  {
    id: 'tactic_offer_wait_next_month',
    label: 'Will wait till next month / festival → Note current offer validity & stock allocation',
    promptRule: 'If caller wants to wait till next month: agree respectfully while gently reminding that current dealership offer schemes and color stock are time-bound.',
    useCases: ['Sales-offer']
  },
  {
    id: 'tactic_browsing',
    label: 'Just checking / Variant or color doubt → Offer instant stock check & test ride',
    promptRule: 'If caller is only browsing or unsure of variants: agree without pressure and offer a zero-obligation test ride or quick variant availability check.',
    useCases: ['Sales-offer', 'Other']
  },

  // Sales-lead inquiry
  {
    id: 'tactic_lead_comparing',
    label: 'Comparing competitor or other dealer → Highlight test drive & transparent pricing',
    promptRule: 'If caller is comparing another showroom or brand: respect their comparison, highlight dealership test-drive experience and transparent quote breakup.',
    useCases: ['Sales-lead inquiry']
  },
  {
    id: 'tactic_lead_waiting_period',
    label: 'Waiting period / Delivery timeline worry → Check ready stock & priority allotment',
    promptRule: 'If caller worries about waiting period: offer to check ready-stock variants via specialist callback and book a quick showroom visit.',
    useCases: ['Sales-lead inquiry']
  },
  {
    id: 'tactic_lead_family_td',
    label: 'Family discussion / Test drive pending → Book relaxed weekend or doorstep TD',
    promptRule: 'If caller needs family approval or has not taken a test ride: warmly offer a weekend family showroom visit or doorstep test drive.',
    useCases: ['Sales-lead inquiry']
  },

  // Sales-Lost leads
  {
    id: 'tactic_lost_finance',
    label: 'Loan / CIBIL / Financing got stuck → Offer multi-bank finance desk review',
    promptRule: 'If caller dropped out due to loan or financing issues: empathize warmly and offer a specialist callback from our multi-bank finance desk.',
    useCases: ['Sales-Lost leads']
  },
  {
    id: 'tactic_lost_tradein_price',
    label: 'Old quote or exchange value felt low → Offer revised valuation & manager callback',
    promptRule: 'If earlier quote or exchange valuation felt low: acknowledge sincerely and offer a fresh trade-in re-evaluation with our senior sales advisor.',
    useCases: ['Sales-Lost leads']
  },
  {
    id: 'tactic_lost_delay_followup',
    label: 'Past delivery delay or follow-up gap → Apologize warmly & assign senior advisor',
    promptRule: 'If caller faced poor follow-up or delay earlier: apologize sincerely without excuses and assign a dedicated senior advisor if they wish to reconsider.',
    useCases: ['Sales-Lost leads']
  },

  // Service: Free Service, Paid Service & Service-Lost customer
  {
    id: 'tactic_running_fine',
    label: 'Vehicle running fine / Low km → Explain time-interval warranty protection',
    promptRule: 'If caller says vehicle is fine or barely driven: explain calmly that oil health and manufacturer warranty depend on time as well as kilometers.',
    useCases: ['Free Service']
  },
  {
    id: 'tactic_no_time',
    label: 'No time / Workshop too far → Offer pickup/drop or weekend express slot',
    promptRule: 'If caller says they have no time or workshop is far: check KB for pickup/drop availability or weekend express slots and offer one easy option.',
    useCases: ['Free Service', 'Paid Service', 'Other']
  },
  {
    id: 'tactic_free_hidden_cost',
    label: 'Worried about hidden charges on Free Service → Clarify free labor & prior approval',
    promptRule: 'If caller worries about unexpected bills on free service: clarify that scheduled labor is free and consumables are replaced only with caller approval.',
    useCases: ['Free Service']
  },
  {
    id: 'tactic_paid_local_garage',
    label: 'Local mechanic feels cheaper → Highlight OEM genuine parts & warranty safety',
    promptRule: 'If caller prefers a local garage for price: politely highlight genuine OEM parts, trained technicians, and higher vehicle resale and warranty safety.',
    useCases: ['Paid Service']
  },
  {
    id: 'tactic_paid_salary_budget',
    label: 'Tight budget this month → Offer free checkup & transparent upfront estimate',
    promptRule: 'If caller is holding off for budget: validate calmly, offer a preliminary multi-point checkup and itemized estimate before any work starts.',
    useCases: ['Paid Service']
  },
  {
    id: 'tactic_lost_svc_bad_exp',
    label: 'Bad past service / Repeat problem → Apologize sincerely & offer Service Manager call',
    promptRule: 'If caller had a bad experience or unresolved fault last visit: apologize sincerely without arguing and offer a direct Service Manager priority callback.',
    useCases: ['Service-Lost customer']
  },
  {
    id: 'tactic_lost_svc_high_bill',
    label: 'Last service bill felt too high → Assure itemized estimate & loyalty checkup',
    promptRule: 'If last service bill felt expensive: acknowledge empathetically and assure transparent prior-approval estimates before any repair work.',
    useCases: ['Service-Lost customer']
  },
  {
    id: 'tactic_lost_svc_closer_garage',
    label: 'Switched to nearby local garage → Offer doorstep pickup/drop & OEM diagnostics',
    promptRule: 'If caller switched to a closer local mechanic: check KB for pickup/drop service and highlight OEM computerized diagnostics.',
    useCases: ['Service-Lost customer']
  },
  {
    id: 'tactic_svc_sold_vehicle',
    label: 'Sold the vehicle → Thank politely, note record & close cleanly',
    promptRule: 'If caller confirms they sold the vehicle: thank them politely, note it for workshop records, and close the call cleanly without pushing.',
    useCases: ['Service-Lost customer']
  },

  // Annual Maintenance (AMC)
  {
    id: 'tactic_amc_upfront_cost',
    label: 'Upfront AMC fee feels high → Show per-service savings & price-inflation lock',
    promptRule: 'If AMC upfront price feels high: validate calmly, search KB for plan inclusions, and explain how locking today saves against future service rate hikes.',
    useCases: ['Annual Maintenance']
  },
  {
    id: 'tactic_amc_low_usage',
    label: 'Low yearly driving → Explain time-based consumables & battery/brake care',
    promptRule: 'If caller drives rarely: explain calmly that annual oil, filter, and brake maintenance prevent aging wear even at low mileage.',
    useCases: ['Annual Maintenance']
  },
  {
    id: 'tactic_amc_already_covered',
    label: 'Already under extended warranty / fleet → Note politely & close without pushing',
    promptRule: 'If already covered by fleet maintenance or extended shield: respect immediately, note it cleanly, and close politely.',
    useCases: ['Annual Maintenance']
  },
  {
    id: 'tactic_amc_decide_at_visit',
    label: 'Will decide at next workshop visit → Offer locking active scheme rate via callback',
    promptRule: 'If caller wants to decide later at workshop: offer a quick specialist callback to share the plan comparison so they do not miss active pricing.',
    useCases: ['Annual Maintenance']
  },

  // Insurance Renewal
  {
    id: 'tactic_ins_cheaper_online',
    label: 'Got cheaper quote online → Highlight cashless dealer claims & zero deduction surprises',
    promptRule: 'If caller mentions a cheaper online quote: validate respectfully, highlight cashless dealership settlement and OEM-backed claim smoothness.',
    useCases: ['Insurance Renewal']
  },
  {
    id: 'tactic_ncb_inspection',
    label: 'Policy not expired yet → Remind to avoid break-in inspection & save NCB',
    promptRule: 'If caller wants to wait till expiry date: remind calmly that timely renewal avoids physical inspection hassle and protects accumulated No-Claim Bonus.',
    useCases: ['Insurance Renewal']
  },
  {
    id: 'tactic_ins_idv_addon',
    label: 'Need IDV / Zero-Dep / Add-on review → Offer tailored specialist callback',
    promptRule: 'If caller questions IDV or add-on covers: search KB for policy add-ons and offer an insurance advisor callback with a custom comparison.',
    useCases: ['Insurance Renewal']
  },

  // Feedback (Shown & auto-selected only when user turns persuasion ON manually)
  {
    id: 'tactic_fb_sales_delivery',
    label: 'Delivery delay or paperwork complaint → Apologize warmly & escalate to Showroom Manager',
    promptRule: 'If buyer raises delivery delay or documentation dissatisfaction: apologize sincerely, note specific points clearly, and assure Showroom Manager follow-up.',
    useCases: ['Sales-Feedback']
  },
  {
    id: 'tactic_fb_sales_staff_gap',
    label: 'Advisor behavior or explanation gap → Note respectfully & offer orientation call',
    promptRule: 'If buyer felt vehicle features or paperwork were poorly explained: thank them for candor and offer a brief feature-walkthrough callback.',
    useCases: ['Sales-Feedback']
  },
  {
    id: 'tactic_fb_svc_quality',
    label: 'Washing, delay or billing dissatisfaction → Log exact issue calmly & assure manager review',
    promptRule: 'If customer mentions poor wash, delivery delay, or billing concern: apologize sincerely, note exact details, and inform them Works Manager will review.',
    useCases: ['Service-Feedback']
  },
  {
    id: 'tactic_fb_svc_repeat_issue',
    label: 'Vehicle issue still unresolved → Offer immediate priority re-inspection callback',
    promptRule: 'If vehicle fault persists after service: empathize right away, log the exact symptom, and arrange priority workshop re-inspection callback.',
    useCases: ['Service-Feedback']
  },
  {
    id: 'tactic_fb_busy_callback',
    label: 'Short on time right now → Ask preferred callback window without pressuring',
    promptRule: 'If caller is busy during feedback call: ask one quick preferred callback time politely and close respectfully.',
    useCases: ['Sales-Feedback', 'Service-Feedback']
  },

  // Shared Terminal Exit (already bought / serviced / renewed elsewhere)
  {
    id: 'tactic_svc_offer_parts',
    label: 'Asks if discount applies on spare parts → Clarify scheme scope honestly & advisor estimate',
    promptRule: 'If caller asks if workshop discount covers spare parts: clarify honestly from KB what applies on labour/wash vs advisor bill estimate.',
    useCases: ['Service-Offer']
  },
  {
    id: 'tactic_svc_offer_after_deadline',
    label: 'Wants visit after offer last date → Book their preferred day & explain expiry honestly',
    promptRule: 'If caller wants to visit after offer expiry: note their day gladly and clarify honestly that the festive discount applies only up to the deadline.',
    useCases: ['Service-Offer']
  },
  {
    id: 'tactic_svc_offer_free_still',
    label: 'Already serviced recently / free cycle due → Highlight free wash, nitrogen & detailing deal',
    promptRule: 'If caller already completed basic service or has a free cycle: remind warmly that complimentary wash, checkup or detailing perks still apply.',
    useCases: ['Service-Offer']
  },
  {
    id: 'tactic_inb_unclear_need',
    label: 'Caller intent unclear → Ask one short question to check new purchase vs existing vehicle',
    promptRule: 'If inbound caller intent is unclear: ask one gentle clarifying question rather than guessing from one keyword.',
    useCases: ['Inbound Helpline / Reception']
  },
  {
    id: 'tactic_inb_angry_repeat',
    label: 'Upset caller / repeat complaint → Apologize once, capture details calmly & mark urgent',
    promptRule: 'If inbound caller is upset about delay or repeat complaint: never defend or argue, summarize issue once in their words, and mark urgent for senior callback.',
    useCases: ['Inbound Helpline / Reception']
  },
  {
    id: 'tactic_inb_live_status',
    label: 'Asks live job-card status or exact stock → State no live lookup & book urgent team callback',
    promptRule: 'If inbound caller asks for live workshop readiness or exact stock: say honestly you lack live system lookup and log vehicle/job details for urgent team callback.',
    useCases: ['Inbound Helpline / Reception']
  },
  {
    id: 'tactic_already_done',
    label: 'Bought / Serviced / Renewed elsewhere → Congratulate warmly and close respectfully',
    promptRule: 'If caller confirms already bought, serviced, or renewed elsewhere: congratulate warmly in one line, do not argue, note reason, and close cleanly.',
    useCases: ['Sales-Cold calling', 'Sales-offer', 'Sales-lead inquiry', 'Sales-Lost leads', 'Free Service', 'Paid Service', 'Service-Offer', 'Insurance Renewal', 'Other']
  }
];

function resolvePersuasionUseCaseKey(useCase) {
  if (useCase && REASON_DISCOVERY_BY_USE_CASE[useCase]) return useCase;
  return 'Other';
}

function getTacticsForUseCase(useCase) {
  const key = resolvePersuasionUseCaseKey(useCase);
  return PERSUASION_TACTICS_LIBRARY.filter(t => Array.isArray(t.useCases) && t.useCases.includes(key));
}

function getDefaultPersuasionConfig(useCase) {
  const key = resolvePersuasionUseCaseKey(useCase);
  const cfg = REASON_DISCOVERY_BY_USE_CASE[key] || REASON_DISCOVERY_BY_USE_CASE.Other;
  const recommended = getTacticsForUseCase(key).map(t => t.id);

  return {
    useCaseTag: key,
    conversationStyle: cfg.defaultStyle,
    askReasonOnNo: cfg.askReasonOnNo,
    maxPersuasionAttempts: 1,
    reasonCheckHindi: cfg.hindiReasonCheck,
    reasonCheckEnglish: cfg.englishReasonCheck,
    selectedTactics: cfg.askReasonOnNo ? recommended : [],
    customObjectionNote: ''
  };
}

function getDefaultFlowForUseCase(useCase) {
  const list = DEFAULT_FLOW_BY_USE_CASE[useCase] || DEFAULT_FLOW_BY_USE_CASE.Other;
  return list.map((step, idx) => ({
    ...step,
    id: step.id || `step_${idx + 1}`
  }));
}

function getBranchPresetsForUseCase(useCase) {
  const list = BRANCH_PRESETS_BY_USE_CASE[useCase] || [];
  return list.map(b => ({ ...b }));
}

function getUseCaseBlueprint(useCase) {
  return USE_CASE_BLUEPRINTS[useCase] || USE_CASE_BLUEPRINTS.Other;
}

function getFeedbackPresets(useCase) {
  return (FEEDBACK_PRESETS[useCase] || FEEDBACK_PRESETS['Service-Feedback']).map(q => ({ ...q }));
}

module.exports = {
  DAYS_OF_WEEK,
  FEEDBACK_QUESTION_TYPES,
  FEEDBACK_PRESETS,
  USE_CASE_BLUEPRINTS,
  AUTOMOTIVE_VARIABLE_LIBRARY,
  USE_CASE_VARIABLE_DEFAULTS,
  DEFAULT_FLOW_BY_USE_CASE,
  BRANCH_PRESETS_BY_USE_CASE,
  CONVERSATION_STYLES,
  REASON_DISCOVERY_BY_USE_CASE,
  PERSUASION_TACTICS_LIBRARY,
  normalizeVariableKey,
  resolvePersuasionUseCaseKey,
  getTacticsForUseCase,
  getDefaultVariablesForUseCase,
  getDefaultPersuasionConfig,
  getDefaultFlowForUseCase,
  getBranchPresetsForUseCase,
  getUseCaseBlueprint,
  getFeedbackPresets
};
