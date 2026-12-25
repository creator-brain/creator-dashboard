export const WORKSHEET_ANSWER_LIMIT = 1200

export const BRAND_WORKSHEET = [
  { title: "Your story", questions: [
    ["where-you-come-from", "Which parts of your upbringing, culture, or community show up in how you see the world?"],
    ["what-shaped-you", "Which experience, challenge, or turning point changed what you care about or how you create?"],
    ["who-influenced-you", "Who inspired or mentored you? What did you take from them and make your own?"],
    ["what-you-bring", "Which skills have you built over time? Which passions, hobbies, or hidden talents would surprise viewers?"],
    ["what-makes-it-personal", "What imperfect moment are you comfortable sharing, and how would you show it honestly?"],
  ] },
  { title: "Develop one story", questions: [
    ["before", "When and where were you? What did you want, believe, or do back then?"],
    ["turning-point", "What happened? Write down a specific detail someone could picture."],
    ["after", "What did you do differently? What changed, and what’s still a work in progress?"],
    ["what-you-could-show", "What photo, object, place, or action would help tell the story? What could a viewer take from it?"],
  ] },
  { title: "Your point of view", questions: [
    ["what-you-stand-for", "Which three values guide your content? Give one example of a choice you made because of a value."],
    ["what-you-believe", "What strong opinion or personal mantra do you return to? What would you push back on in your niche?"],
    ["how-you-sound", "How would a friend describe your voice? Write a phrase, reaction, or bit of humor that sounds like you."],
    ["who-youre-talking-to", "Picture one viewer or ideal client. What problem are they trying to solve? What do they ask you for help with?"],
    ["why-they-come-back", "What should someone feel or gain after spending time with your content? How do you invite them to join in?"],
  ] },
  { title: "What viewers recognize", questions: [
    ["habits-and-mannerisms", "What rituals, gestures, expressions, or little interactions are recognizably yours on camera?"],
    ["space-and-styling", "How would you set up your usual filming space? Which props, clothes, or accessories feel like you?"],
    ["your-visual-style", "Which colors, fonts, graphics, or editing details fit your personality? What mood should they create?"],
    ["your-sound", "What suits your videos? Consider speech, voiceover, room sound, music, sound effects, or silence."],
    ["what-you-share", "How much of your everyday life belongs alongside your professional work? Where are your boundaries?"],
  ] },
  { title: "What you make and where it’s going", questions: [
    ["topics-and-formats", "What three topics could you return to regularly? Which formats let you show your point of view best?"],
    ["platforms-and-rhythm", "How often can you post? What changes by platform, and what should viewers recognize across all of them?"],
    ["your-place-in-the-market", "What niche and location shape your work? What do you sell, and why would someone choose it?"],
    ["partnerships-and-community", "Which collaborators, brands, or communities fit your values? What would you like to build together?"],
    ["your-next-chapter", "What do you want to build long term? What do you do differently today, and what could you improve?"],
  ] },
  { title: "Test one video idea", questions: [
    ["video-idea", "Why would your viewer care, what can you show to deliver the payoff, and what is one useful next step?"],
  ] },
]

export function normalizeWorksheet(answers) {
  const worksheet = {}
  for (const { questions } of BRAND_WORKSHEET) {
    for (const [id] of questions) {
      const answer = answers?.[id]
      if (typeof answer === 'string' && answer.trim()) {
        worksheet[id] = answer.slice(0, WORKSHEET_ANSWER_LIMIT)
      }
    }
  }
  return worksheet
}
