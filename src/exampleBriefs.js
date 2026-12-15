const ecommerce = {
    slug: "e-commerce",
    title: "E-commerce website",
    original_request: "Build a modern e-commerce website with payment integration. I need it ASAP.",
    professional_draft: "Develop a modern e-commerce website with integrated payments. The client has requested a quick turnaround.",
    confirmed_requirements: [
        { requirement: "E-commerce website", source_quote: "e-commerce website" },
        { requirement: "Payment integration", source_quote: "payment integration" },
    ],
    recommended_ideas: [
        { title: "Test the payment failure flow", reason: "Confirm that customers can retry checkout without placing duplicate orders." },
        { title: "Define the order confirmation email", reason: "Agree on what customers receive after a successful purchase." },
    ],
    unclear_wording: [
        { quote: "modern", reason: "Design direction needs an example or preference." },
        { quote: "ASAP", reason: "A specific launch date is needed." },
    ],
    missing_decisions: [
        { topic: "Number of pages", description: "No pages were specified." },
        { topic: "Budget", description: "No budget range was provided." },
        { topic: "Content ownership", description: "Who supplies product copy and images?" },
        { topic: "Acceptance criteria", description: "How will the finished work be approved?" },
    ],
    deliverables: [
        { title: "E-commerce website", status: "confirmed", source_quote: "e-commerce website", completed: false },
        { title: "Payment integration", status: "confirmed", source_quote: "payment integration", completed: false },
        { title: "Home page", status: "needs_clarification", completed: false },
        { title: "Products page", status: "needs_clarification", completed: false },
        { title: "Cart page", status: "needs_clarification", completed: false },
        { title: "Checkout page", status: "needs_clarification", completed: false },
    ],
    client_questions: [
        { question: "What date must the site go live?", related_topic: "Delivery deadline" },
        { question: "Which pages should the site include?", related_topic: "Number of pages" },
        { question: "What budget range has been approved?", related_topic: "Budget" },
        { question: "Who supplies product copy and images?", related_topic: "Content ownership" },
        { question: "Which sites reflect the desired design?", related_topic: "Design direction" },
        { question: "What tests will the client use to sign off?", related_topic: "Acceptance criteria" },
    ],
};

function makeExample({ slug, title, request, draft, confirmed, unclear, missing, proposed, ideas, questions }) {
    return {
        slug,
        title,
        original_request: request,
        professional_draft: draft,
        confirmed_requirements: confirmed.map(([requirement, source_quote]) => ({ requirement, source_quote })),
        unclear_wording: unclear.map(([quote, reason]) => ({ quote, reason })),
        missing_decisions: missing.map(([topic, description]) => ({ topic, description })),
        deliverables: [
            ...confirmed.map(([title, source_quote]) => ({ title, source_quote, status: "confirmed", completed: false })),
            ...proposed.map((title) => ({ title, status: "needs_clarification", completed: false })),
        ],
        recommended_ideas: ideas.map(([title, reason]) => ({ title, reason })),
        client_questions: questions.map(([question, related_topic]) => ({ question, related_topic })),
    };
}

export const exampleBriefs = [
    ecommerce,
    makeExample({
        slug: "workshop-booking",
        title: "Workshop booking",
        request: "We run pottery workshops on weekends. Let guests book online, cap each class at 12 seats, and email a confirmation. Keep it easy when someone cancels.",
        draft: "Build a booking flow for weekend pottery workshops. Guests can reserve one of 12 seats per session and receive an email confirmation. Define cancellation handling and staff controls before implementation.",
        confirmed: [
            ["Online workshop booking", "book online"],
            ["12 seats per class", "cap each class at 12 seats"],
            ["Booking confirmation email", "email a confirmation"],
        ],
        unclear: [["Keep it easy", "The cancellation and rebooking flow needs a clear policy."]],
        missing: [
            ["Cancellation window", "Specify when guests can cancel and what happens to the seat."],
            ["Schedule ownership", "Decide who can create or change workshop sessions."],
        ],
        proposed: ["Cancellation workflow", "Staff schedule editor"],
        ideas: [
            ["Offer a waitlist", "Give guests a way to claim a seat when it becomes available."],
            ["Send booking reminders", "Agree on how far ahead guests should get a reminder."],
        ],
        questions: [
            ["How close to a workshop can guests cancel?", "Cancellation window"],
            ["Who manages dates, times, and seat limits?", "Schedule ownership"],
            ["Do guests pay at booking or at the workshop?", "Payment policy"],
            ["What details should the confirmation email include?", "Booking email"],
        ],
    }),
    makeExample({
        slug: "inventory-dashboard",
        title: "Inventory dashboard",
        request: "Give our store managers a dashboard that imports a daily CSV and flags products below five units. Make missed imports obvious and keep the reports simple.",
        draft: "Build an inventory dashboard for store managers. Import a daily CSV, flag products with fewer than five units, and surface failed or missing imports. Confirm the file format and the reports managers actually need.",
        confirmed: [
            ["Daily CSV import", "imports a daily CSV"],
            ["Flag stock below five units", "flags products below five units"],
            ["Missed import indicator", "Make missed imports obvious"],
        ],
        unclear: [["keep the reports simple", "Agree on which metrics and filters managers need."]],
        missing: [
            ["CSV column format", "Provide a sample file and define the product identifier."],
            ["Import schedule", "Specify when the file is expected and who supplies it."],
        ],
        proposed: ["Inventory report filters", "Import audit log"],
        ideas: [
            ["Show when stock was last updated", "Help managers spot stale numbers before making decisions."],
            ["Preview rejected CSV rows", "Let staff correct bad rows without redoing the entire import."],
        ],
        questions: [
            ["Can you share a sample CSV with the required columns?", "CSV column format"],
            ["What time should each store’s file arrive?", "Import schedule"],
            ["Should managers see one store or all locations?", "Access and filters"],
            ["Who should be notified when an import is missed?", "Import failures"],
        ],
    }),
    makeExample({
        slug: "member-newsletter",
        title: "Member newsletter",
        request: "Set up a monthly newsletter for our community garden. Members should subscribe from a signup page and get a welcome email. Please make it feel like us.",
        draft: "Launch a monthly community garden newsletter with a subscriber signup page and a welcome email. Confirm the newsletter platform, publishing workflow, and visual direction before setup.",
        confirmed: [
            ["Monthly newsletter", "a monthly newsletter"],
            ["Subscriber signup page", "a signup page"],
            ["Welcome email", "get a welcome email"],
        ],
        unclear: [["make it feel like us", "Share examples of the garden’s voice and visual style."]],
        missing: [
            ["Newsletter platform", "Choose the tool for storing subscriptions and sending issues."],
            ["Editorial ownership", "Name the person who drafts, approves, and sends each issue."],
        ],
        proposed: ["Email template", "Subscriber import"],
        ideas: [
            ["Preview an issue on mobile", "Make sure events and calls to action stay easy to read."],
            ["Plan the first three issues", "Collect recurring sections and content owners before launch."],
        ],
        questions: [
            ["Which newsletter platform should the signup page connect to?", "Newsletter platform"],
            ["Who will draft and approve each monthly issue?", "Editorial ownership"],
            ["Do you have a logo, existing emails, or tone examples?", "Visual direction"],
            ["Is there an existing subscriber list to migrate?", "Subscriber import"],
        ],
    }),
];

export function shuffleExamples() {
    const shuffled = [...exampleBriefs];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
    }
    return shuffled;
}

export function examplePath(example) {
    return `/dashboard?example=${encodeURIComponent(example.slug)}`;
}
