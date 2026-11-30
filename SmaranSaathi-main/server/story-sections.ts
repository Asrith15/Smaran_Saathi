const limit = 1800

// Prefer paragraphs. Split unusually long paragraphs at word boundaries, or
// grapheme boundaries for text without suitable breaks.
export function storySections(content: string) {
  const sections: string[] = []
  let section = ''
  function append(part: string, separator: string) {
    if (section && section.length + separator.length + part.length > limit) {
      sections.push(section)
      section = ''
    }
    section += (section ? separator : '') + part
  }

  for (const paragraph of content.trim().split(/\n\s*\n/)) {
    if (paragraph.length <= limit) {
      append(paragraph, '\n\n')
      continue
    }
    if (section) {
      sections.push(section)
      section = ''
    }
    const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(paragraph)
    let part = ''
    for (const { segment } of segments) {
      if (part && part.length + segment.length > limit) {
        const latestSpace = part.lastIndexOf(' ')
        const split = latestSpace > limit / 2 ? latestSpace : part.length
        sections.push(part.slice(0, split))
        part = part.slice(split).trimStart()
      }
      // Bound even a malformed grapheme consisting of thousands of combining marks.
      if (segment.length > limit) {
        if (part) sections.push(part)
        for (let offset = 0; offset < segment.length; offset += limit) {
          sections.push(segment.slice(offset, offset + limit))
        }
        part = ''
      } else {
        part += segment
      }
    }
    section = part
  }
  if (section) sections.push(section)
  return sections
}

export const storyLanguageNotice = {
  Tamil: 'இந்தக் கதை வேறு மொழியில் உள்ளது. கதையைப் படிக்கலாம் அல்லது வேறொரு கதையைத் தேர்ந்தெடுக்கலாம்.',
  English: 'This story is written in another language. You can read it or choose another story.',
  Hindi: 'यह कहानी दूसरी भाषा में लिखी है। आप इसे पढ़ सकते हैं या कोई और कहानी चुन सकते हैं।',
  Telugu: 'ఈ కథ వేరే భాషలో ఉంది. దీన్ని చదవవచ్చు లేదా మరో కథను ఎంచుకోవచ్చు.',
  Kannada: 'ಈ ಕಥೆ ಬೇರೆ ಭಾಷೆಯಲ್ಲಿದೆ. ಇದನ್ನು ಓದಬಹುದು ಅಥವಾ ಇನ್ನೊಂದು ಕಥೆಯನ್ನು ಆಯ್ಕೆ ಮಾಡಬಹುದು.',
  Bengali: 'এই গল্পটি অন্য ভাষায় আছে। আপনি এটি পড়তে পারেন বা অন্য গল্প বেছে নিতে পারেন।',
  Malayalam: 'ഈ കഥ മറ്റൊരു ഭാഷയിലാണ്. ഇത് വായിക്കാം, അല്ലെങ്കിൽ മറ്റൊരു കഥ തിരഞ്ഞെടുക്കാം.',
}
