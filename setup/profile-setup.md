# Set up your GTM profile

Claude: follow this only when the user has asked to set up or update their GTM profile. The result is ~/.claude/CLAUDE.md, which Claude Code reads in every project on this machine.

## Before you start

- If ~/.claude/CLAUDE.md already exists, read it, show the user what it says, and change only what they ask to change. Never replace it.
- If this is a cloud session or another throwaway container (for example, CLAUDE_CODE_REMOTE is true), say that the file will disappear with the session. Offer to print the profile in the chat instead, so they can save it on their own computer.
- The user can skip any question or stop at any time. Write down only what they told you, and leave out sections they skipped.

Walk the user through these questions conversationally. Be warm and direct — this is a colleague setting up their workspace, not a customer filling out a form.

**Step 1: Who are you?**
- What's your name?
- What's your title and company?
- One sentence: what do you do day-to-day?

**Step 2: What do you sell?**
- What does your company sell? (product/service, one sentence)
- Who buys it? (target buyer title and company type)
- What's your average deal size and sales cycle length? (rough is fine)

**Step 3: Who's your ICP?**
- What industry or vertical do your best customers come from?
- What company size (employees or revenue) is your sweet spot?
- What signals tell you a company is a good fit? (tech stack, funding stage, hiring patterns, etc.)

**Step 4: Who do you compete with?**
- Name your top 3-5 competitors.
- In one sentence each, how do you position against them?

**Step 5: What tools do you use?**
- CRM? (Salesforce, HubSpot, Clarify, etc.)
- Outreach platform? (Outreach, Salesloft, lemlist, Reply.io, etc.)
- Any other tools you use daily?

### After the conversation:

Generate a `~/.claude/CLAUDE.md` file using the Write tool with the following structure. Fill it in based on their answers. Use their natural language — don't over-formalize it.

```markdown
# Claude Code — [Name]'s Configuration

## About Me

[Name], [Title] at [Company]. [One sentence about what they do.]

## My Company

**What we sell:** [Product/service description]
**Target buyer:** [Buyer title] at [company type]
**Deal size:** [Range] | **Sales cycle:** [Duration]

## Ideal Customer Profile

- **Industry:** [Industries]
- **Company size:** [Size range]
- **Signals:** [Buying signals they mentioned]

## Competitors

| Competitor | Our Positioning |
|-----------|----------------|
| [Name] | [How they differentiate] |
| [Name] | [How they differentiate] |
| [Name] | [How they differentiate] |

## Tools I Use

- **CRM:** [Tool]
- **Outreach:** [Tool]
- **Other:** [Tools]

## Installed Skills

AI GTM skills linked from [full path of this checkout]/skills.
Use trigger phrases naturally, for example "prep me for my call with Acme Corp" or "audit my pipeline."

---

*Update this file anytime your role, ICP, or competitive landscape changes.*
```

After writing the file, confirm it was created and tell the user they're all set. Mention that they can update it anytime by editing `~/.claude/CLAUDE.md` or by asking Claude to update it for them.
