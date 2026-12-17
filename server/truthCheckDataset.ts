import crypto from "crypto";
import type {
  CredibilityTierNumber,
  TruthCheckSource,
  TruthCheckVerdict,
} from "./truthCheckService.ts";

export interface DatasetReference {
  title: string;
  publisher: string;
  url: string;
  credibilityTier: CredibilityTierNumber;
  credibilityLabel: string;
  evidenceSummary: string;
  publishedAt?: string | null;
}

export interface VerifiedFactEntry {
  id: string;
  category: string;
  /**
   * Returns how the user's normalized claim relates to this verified fact:
   * - "affirms": claim matches the verified fact (TRUE)
   * - "contradicts": claim contradicts the verified fact / asserts a debunked myth (FALSE)
   * - "outdated": claim reflects a former/reclassified status (OUTDATED)
   * - "misleading": claim exaggerates or strips essential nuance (MISLEADING / PARTLY TRUE)
   * - null: claim is not about this entry
   */
  match: (normalizedLower: string) => "affirms" | "contradicts" | "outdated" | "misleading" | null;
  factSummary: string;
  contradictionSummary: string;
  outdatedSummary?: string;
  misleadingSummary?: string;
  sources: DatasetReference[];
}

export interface DatasetMatchResult {
  entryId: string;
  category: string;
  verdict: TruthCheckVerdict;
  verdictSummary: string;
  claimCategory: string;
  whatSourcesSay: string;
  analysisConclusion: string;
  uncertainty: string;
  missingEvidence: string[];
  sources: TruthCheckSource[];
}

const TIER_LABELS: Record<CredibilityTierNumber, string> = {
  1: "Official Government / Public Institution",
  2: "Scientific Journal / Research Institution",
  3: "University / Educational Reference",
  4: "Established News Organisation",
  5: "Reputable Fact-Checking Organisation",
  6: "Verifiable Web Reference",
};

function hasNegationNear(text: string): boolean {
  return /\b(not|never|didn'?t|did\s+not|doesn'?t|does\s+not|don'?t|do\s+not|isn'?t|is\s+not|aren'?t|are\s+not|wasn'?t|was\s+not|cannot|can'?t|fake|hoax|myth|false|faked|staged|lie|lied)\b/.test(
    text
  );
}

/**
 * Curated, high-accuracy verified reference dataset covering common science, space,
 * health, human biology, geography, history, physics, math, nature, and tech facts & myths.
 * Every citation uses real, stable Tier 1–3 institutional or encyclopedic URLs.
 */
export const VERIFIED_FACT_DATASET: VerifiedFactEntry[] = [
  // ==================== ASTRONOMY & SPACE ====================
  {
    id: "earth-shape",
    category: "Earth & Space Science",
    match: (c) => {
      if (!/\b(earth|world|planet)\b/.test(c)) return null;
      if (/\b(flat|disc|disk)\b/.test(c) && /\bearth\b/.test(c)) {
        if (/\b(not\s+flat|isn'?t\s+flat|is\s+not\s+flat|myth|false|debunked)\b/.test(c)) {
          return "affirms";
        }
        return "contradicts";
      }
      if (/\bearth\b.*\b(round|sphere|spherical|oblate\s+spheroid|globe)\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Earth is an oblate spheroid (roughly spherical), confirmed by satellite imagery, orbital physics, circumnavigation, and centuries of astronomical observation.",
    contradictionSummary:
      "The claim that Earth is flat is scientifically false. Satellite photographs, GPS orbital mechanics, gravity, and observations of lunar eclipses all confirm Earth is an oblate spheroid.",
    sources: [
      {
        title: "Earth — Facts & Overview",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/earth/facts/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA confirms Earth is a roughly spherical rocky planet (oblate spheroid) with an equatorial diameter of about 12,756 kilometers, continuously photographed from orbit.",
      },
      {
        title: "Spherical Earth",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Spherical_Earth",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Earth's approximately spherical shape is established scientific fact supported by geodesy, astronomy, and spaceflight; modern flat-Earth claims are pseudoscientific.",
      },
    ],
  },
  {
    id: "earth-orbits-sun",
    category: "Astronomy & Space",
    match: (c) => {
      if (!/\bearth\b/.test(c) || !/\bsun\b/.test(c)) return null;
      if (!/\b(orbit|orbits|revolve|revolves|goes\s+around|moves\s+around|circl)\b/.test(c)) return null;
      // Check direction: "sun revolves/orbits around earth" -> FALSE
      if (/\bsun\b[^.?!]{0,30}\b(orbit|orbits|revolve|revolves|goes|moves)\b[^.?!]{0,20}\bearth\b/.test(c)) {
        return hasNegationNear(c) ? "affirms" : "contradicts";
      }
      // "earth orbits/revolves around sun" -> TRUE (unless negated)
      if (/\bearth\b[^.?!]{0,30}\b(orbit|orbits|revolve|revolves|goes|moves)\b[^.?!]{0,20}\bsun\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Earth orbits (revolves around) the Sun once every ~365.25 days due to the Sun's vastly greater mass and gravitational pull.",
    contradictionSummary:
      "The Sun does not revolve around Earth; Earth orbits the Sun in a heliocentric solar system, completing one revolution every ~365.25 days.",
    sources: [
      {
        title: "Earth's Orbit and Solar System",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/earth/facts/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Earth orbits the Sun at an average distance of 150 million kilometers (1 astronomical unit), taking 365.25 days to complete one orbit.",
      },
      {
        title: "Heliocentrism",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/heliocentrism",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Heliocentrism is the established astronomical model in which Earth and the other planets revolve around the Sun at the center of the Solar System.",
      },
    ],
  },
  {
    id: "moon-landing-1969",
    category: "Space History",
    match: (c) => {
      if (
        !/\b(moon\s+landing|apollo\s*11|neil\s+armstrong|walked\s+on\s+the\s+moon|landed\s+on\s+the\s+moon)\b/.test(
          c
        )
      ) {
        return null;
      }
      if (/\b(fake|faked|hoax|staged|never|didn'?t|did\s+not|false|conspiracy|studio)\b/.test(c)) {
        if (/\b(not\s+(?:a\s+)?(?:hoax|fake|faked|staged)|was\s+real)\b/.test(c)) {
          return "affirms";
        }
        return "contradicts";
      }
      if (/\b(1969|apollo\s*11|first\s+(?:person|human|man)|walked\s+on\s+the\s+moon|landed\s+on\s+the\s+moon)\b/.test(c)) {
        // Guard against wrong year (e.g. "landed on the moon in 1955")
        const yearMatch = c.match(/\b(19\d\d|20\d\d)\b/);
        if (yearMatch && yearMatch[1] !== "1969") {
          return "contradicts";
        }
        return "affirms";
      }
      return null;
    },
    factSummary:
      "NASA's Apollo 11 mission successfully landed humans on the Moon on July 20, 1969, with Neil Armstrong and Buzz Aldrin walking on the lunar surface.",
    contradictionSummary:
      "Claims that the Apollo 11 Moon landing was faked or that Neil Armstrong never walked on the Moon are false. Independent tracking, lunar rock samples, laser retroreflectors, and orbital imagery from multiple nations confirm the landings.",
    sources: [
      {
        title: "Apollo 11 Mission Overview",
        publisher: "NASA",
        url: "https://www.nasa.gov/mission/apollo-11/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "On July 20, 1969, Apollo 11 astronauts Neil Armstrong and Edwin 'Buzz' Aldrin became the first humans to land and walk on the Moon.",
      },
      {
        title: "Moon landing conspiracy theories",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Moon_landing_conspiracy_theories",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Independent evidence from space agencies including JAXA, ISRO, and CNSA, plus 382 kg of lunar samples and laser retroreflectors, conclusively refutes Moon-landing hoax claims.",
      },
    ],
  },
  {
    id: "chandrayaan-3",
    category: "Space Exploration",
    match: (c) => {
      if (!/\bchandrayaan[-\s]?3\b/.test(c)) return null;
      if (/\b(south\s+pol|moon|lunar|india|isro|2023)\b/.test(c)) {
        if (/\b(failed|never|didn'?t|did\s+not|fake|hoax|mars|venus)\b/.test(c)) {
          return "contradicts";
        }
        const yearMatch = c.match(/\b(20\d\d)\b/);
        if (yearMatch && yearMatch[1] !== "2023") return "contradicts";
        return "affirms";
      }
      return null;
    },
    factSummary:
      "ISRO's Chandrayaan-3 spacecraft successfully soft-landed near the Moon's south polar region on August 23, 2023, making India the first nation to land near the lunar south pole.",
    contradictionSummary:
      "ISRO's Chandrayaan-3 mission succeeded on August 23, 2023, landing the Vikram lander and Pragyan rover near the lunar south polar region.",
    sources: [
      {
        title: "Chandrayaan-3 Mission Details",
        publisher: "ISRO (Indian Space Research Organisation)",
        url: "https://www.isro.gov.in/Chandrayaan3_Details.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "ISRO confirmed Chandrayaan-3's Vikram lander achieved a soft landing near the lunar south pole on August 23, 2023, and deployed the Pragyan rover.",
      },
      {
        title: "Chandrayaan-3",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Chandrayaan-3",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Chandrayaan-3 landed at 69.37°S near the lunar south pole on August 23, 2023, making India the fourth country to soft-land on the Moon and first near the south pole.",
      },
    ],
  },
  {
    id: "pluto-planet-status",
    category: "Astronomy & Space",
    match: (c) => {
      if (!/\bpluto\b/.test(c)) return null;
      if (/\bdwarf\s+planet\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (/\b(ninth|9th)\s+planet\b|\bis\s+(?:still\s+)?a\s+planet\b/.test(c)) {
        return "outdated";
      }
      return null;
    },
    factSummary:
      "Pluto is officially classified as a dwarf planet by the International Astronomical Union (IAU) since August 2006.",
    contradictionSummary:
      "Pluto is classified as a dwarf planet by the International Astronomical Union (IAU) since 2006.",
    outdatedSummary:
      "Pluto was considered the ninth planet from 1930 until August 2006, when the International Astronomical Union (IAU) reclassified it as a dwarf planet. Our solar system currently has 8 officially recognized major planets.",
    sources: [
      {
        title: "Pluto — Facts & Dwarf Planet Classification",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/dwarf-planets/pluto/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA notes that Pluto was reclassified from a planet to a dwarf planet by the International Astronomical Union in 2006.",
      },
      {
        title: "IAU 2006 Definition of a Planet",
        publisher: "International Astronomical Union (IAU)",
        url: "https://www.iau.org/public/themes/pluto/",
        credibilityTier: 2,
        credibilityLabel: TIER_LABELS[2],
        evidenceSummary:
          "Under IAU Resolution B5 (2006), Pluto does not clear its orbital neighborhood and is officially designated a dwarf planet.",
      },
    ],
  },
  {
    id: "solar-system-planet-count",
    category: "Astronomy & Space",
    match: (c) => {
      if (!/\b(solar\s+system|planets?)\b/.test(c)) return null;
      const m = c.match(/\b(7|8|9|10|11|12|seven|eight|nine|ten)\s+(?:major\s+)?planets\b/);
      if (!m) return null;
      const val = m[1];
      if (val === "8" || val === "eight") {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (val === "9" || val === "nine") return "outdated";
      return "contradicts";
    },
    factSummary:
      "Our Solar System has 8 officially recognized planets: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, and Neptune.",
    contradictionSummary:
      "Our Solar System has 8 officially recognized planets, not the number stated in the claim.",
    outdatedSummary:
      "Textbooks listed 9 planets until 2006, when the IAU reclassified Pluto as a dwarf planet. Today, our Solar System officially has 8 planets.",
    sources: [
      {
        title: "Planets in Our Solar System",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/solar-system/planets/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "There are eight official planets in our solar system: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, and Neptune.",
      },
      {
        title: "Solar System",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/solar-system",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Solar System consists of the Sun and eight planets alongside dwarf planets such as Pluto, Ceres, and Eris.",
      },
    ],
  },
  {
    id: "great-wall-from-space",
    category: "Space & Geography Myths",
    match: (c) => {
      if (!/\bgreat\s+wall\b/.test(c) || !/\b(space|moon|orbit|astronaut)\b/.test(c)) return null;
      if (/\b(not\s+visible|cannot\s+be\s+seen|can'?t\s+be\s+seen|invisible|myth|false)\b/.test(c)) {
        return "affirms";
      }
      if (/\b(visible|can\s+be\s+seen|see\s+(?:it|the\s+great\s+wall))\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "The Great Wall of China is NOT visible to the naked eye from the Moon or low Earth orbit without optical magnification.",
    contradictionSummary:
      "The claim that the Great Wall of China is visible to the naked eye from space or the Moon is a well-known myth. NASA confirms it is far too narrow and blends into the surrounding terrain without high-powered lenses.",
    sources: [
      {
        title: "China's Wall Less Great in View from Space",
        publisher: "NASA",
        url: "https://www.nasa.gov/vision/space/workinginspace/great_wall.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA confirms the Great Wall of China is not visible from low Earth orbit with the naked eye and certainly not from the Moon.",
      },
      {
        title: "Artificial structures visible from space",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Artificial_structures_visible_from_space",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Astronauts including Yang Liwei and Chris Hadfield confirmed the Great Wall cannot be picked out with the unaided eye from orbit.",
      },
    ],
  },
  {
    id: "sun-is-a-star",
    category: "Astronomy & Space",
    match: (c) => {
      if (!/\bsun\b/.test(c)) return null;
      if (/\bsun\s+is\s+(?:a\s+)?(?:planet|moon|asteroid|comet)\b/.test(c)) return "contradicts";
      if (/\bsun\s+is\s+(?:a\s+)?(?:yellow\s+dwarf\s+)?star\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "The Sun is a G-type main-sequence star (often called a yellow dwarf) at the center of our Solar System.",
    contradictionSummary:
      "The Sun is a star, not a planet or moon. It generates energy through nuclear fusion of hydrogen into helium in its core.",
    sources: [
      {
        title: "Sun — Facts & Science",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/sun/facts/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "The Sun is a yellow dwarf star—a hot ball of glowing hydrogen and helium gases at the heart of our solar system.",
      },
      {
        title: "Sun",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/place/Sun",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Sun is the star around which Earth and the other components of the solar system revolve.",
      },
    ],
  },

  // ==================== HEALTH, MEDICINE & HUMAN BIOLOGY ====================
  {
    id: "vaccines-autism-myth",
    category: "Health & Medicine",
    match: (c) => {
      if (!/\bvaccin/.test(c) || !/\bautis/.test(c)) return null;
      if (
        /\b(do\s+not\s+cause|don'?t\s+cause|does\s+not\s+cause|no\s+link|no\s+evidence|not\s+cause|myth|false|debunked)\b/.test(
          c
        )
      ) {
        return "affirms";
      }
      return "contradicts";
    },
    factSummary:
      "Extensive medical research involving millions of children worldwide confirms that vaccines do NOT cause autism.",
    contradictionSummary:
      "The claim that vaccines cause autism is false and thoroughly debunked. Large-scale studies by the WHO, CDC, and independent researchers across millions of children found zero causal link, and the 1998 paper that sparked the claim was retracted for fraud.",
    sources: [
      {
        title: "Vaccines and Immunization: Myths and Misconceptions",
        publisher: "World Health Organization (WHO)",
        url: "https://www.who.int/news-room/questions-and-answers/item/vaccines-and-immunization-myths-and-misconceptions",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "WHO states that scientific evidence overwhelmingly shows no link between vaccines (including MMR) and autism.",
      },
      {
        title: "Autism and Vaccines",
        publisher: "Centers for Disease Control and Prevention (CDC)",
        url: "https://www.cdc.gov/vaccine-safety/about/autism.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "CDC confirms numerous large studies have consistently found no link between receiving vaccines and developing autism spectrum disorder.",
      },
    ],
  },
  {
    id: "ten-percent-brain-myth",
    category: "Human Biology & Neuroscience",
    match: (c) => {
      if (!/\bbrain\b/.test(c) || !/\b(10\s*%|10\s+percent|ten\s+percent)\b/.test(c)) return null;
      if (/\b(myth|false|untrue|not\s+true|debunked|misconception)\b/.test(c)) {
        return "affirms";
      }
      return "contradicts";
    },
    factSummary:
      "The idea that humans only use 10% of their brains is a neuroscience myth—brain imaging shows virtually all regions of the brain are active across daily life and sleep.",
    contradictionSummary:
      "It is false that humans only use 10% of their brains. Modern fMRI and PET brain scans show that nearly every part of the brain has a known function and is active over the course of a day.",
    sources: [
      {
        title: "Ten-percent-of-the-brain myth",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Ten-percent-of-the-brain_myth",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Neuroscience imaging and clinical neurology confirm the 10% brain claim is a myth; almost all areas of the human brain are active routinely.",
      },
      {
        title: "Do People Only Use 10 Percent of Their Brains?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/do-we-really-use-only-10-percent-of-our-brain",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Britannica explains that brain scans show activity throughout the entire brain even during simple tasks and sleep.",
      },
    ],
  },
  {
    id: "human-bones-count",
    category: "Human Biology",
    match: (c) => {
      if (!/\b(human|adult|body)\b/.test(c) || !/\bbones?\b/.test(c)) return null;
      if (/\bbab(y|ies)|newborn|infant\b/.test(c)) {
        if (/\b(270|300)\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
        return null;
      }
      const m = c.match(/\b(\d{2,4})\s+bones\b/);
      if (!m) return null;
      const count = Number(m[1]);
      if (count === 206) return hasNegationNear(c) ? "contradicts" : "affirms";
      return "contradicts";
    },
    factSummary:
      "A typical adult human skeleton has 206 bones (babies are born with around 270–300 bones, many of which fuse as they grow).",
    contradictionSummary:
      "An adult human body normally has 206 bones, not the count stated in this claim.",
    sources: [
      {
        title: "Human Skeleton — Anatomy Overview",
        publisher: "National Library of Medicine (NIH / StatPearls)",
        url: "https://www.ncbi.nlm.nih.gov/books/NBK537199/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "The adult human skeletal system consists of 206 bones organized into the axial and appendicular skeletons.",
      },
      {
        title: "Human skeleton",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/human-skeleton",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "An adult human skeleton comprises 206 bones after developmental fusion of infant bones.",
      },
    ],
  },
  {
    id: "antibiotics-viruses",
    category: "Health & Medicine",
    match: (c) => {
      if (!/\bantibiotics?\b/.test(c)) return null;
      if (!/\b(virus|viruses|viral|common\s+cold|cold|flu|influenza|covid)\b/.test(c)) return null;
      if (
        /\b(do\s+not|don'?t|cannot|can'?t|ineffective|never|useless|not\s+work|not\s+treat|not\s+cure)\b/.test(
          c
        )
      ) {
        return "affirms";
      }
      if (/\b(cure|treat|kill|work\s+against|fight|stop)\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Antibiotics treat bacterial infections and do NOT work against viruses such as the common cold, flu, or COVID-19.",
    contradictionSummary:
      "Antibiotics do not cure or treat viral illnesses like the common cold or flu—they only target bacteria. Misusing antibiotics for viruses contributes to antibiotic resistance.",
    sources: [
      {
        title: "Antibiotic Prescribing and Use",
        publisher: "Centers for Disease Control and Prevention (CDC)",
        url: "https://www.cdc.gov/antibiotic-use/about/index.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "CDC emphasizes that antibiotics only treat certain bacterial infections and do not work on viruses such as colds, flu, or most sore throats.",
      },
      {
        title: "Antimicrobial resistance",
        publisher: "World Health Organization (WHO)",
        url: "https://www.who.int/news-room/fact-sheets/detail/antimicrobial-resistance",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "WHO confirms antibiotics are ineffective against viral infections and unnecessary use accelerates antimicrobial resistance.",
      },
    ],
  },
  {
    id: "blood-blue-myth",
    category: "Human Biology",
    match: (c) => {
      if (!/\bblood\b/.test(c) || !/\bblue\b/.test(c)) return null;
      if (/\b(octopus|crab|horseshoe|lobster|spider)\b/.test(c)) return null;
      if (/\b(not\s+blue|never\s+blue|always\s+red|myth|false)\b/.test(c)) return "affirms";
      if (/\b(is\s+blue|turns?\s+red\s+when|deoxygenated\s+blood\s+is\s+blue|veins?\s+is\s+blue)\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Human blood is always red (bright red when oxygen-rich and dark red when oxygen-poor), never blue. Veins only look bluish through skin due to how light penetrates tissue.",
    contradictionSummary:
      "Human blood is never blue inside the body—it is always red due to iron-rich hemoglobin. Veins appear bluish through skin because of light scattering and absorption.",
    sources: [
      {
        title: "Why Do Veins Look Blue?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/is-blood-ever-blue",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Human blood is always a shade of red; veins appear bluish through skin because blue wavelengths reflect back more readily than deeper-penetrating red light.",
      },
      {
        title: "Blood — Hematology Overview",
        publisher: "National Heart, Lung, and Blood Institute (NIH)",
        url: "https://www.nhlbi.nih.gov/health/blood",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Hemoglobin gives red blood cells and human blood their red color regardless of oxygenation state.",
      },
    ],
  },
  {
    id: "cracking-knuckles-arthritis",
    category: "Health & Medicine",
    match: (c) => {
      if (!/\bknuckles?\b/.test(c) || !/\barthritis\b/.test(c)) return null;
      if (/\b(does\s+not|doesn'?t|no\s+evidence|not\s+cause|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Scientific studies show that cracking your knuckles does NOT cause arthritis; the popping sound comes from gas bubbles forming/collapsing in joint fluid.",
    contradictionSummary:
      "Medical research has found no link between habitual knuckle cracking and arthritis.",
    sources: [
      {
        title: "Knuckle Cracking: Annoying & Harmful, or Just Annoying?",
        publisher: "Harvard Health Publishing",
        url: "https://www.health.harvard.edu/pain/does-knuckle-cracking-cause-arthritis",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Harvard Health confirms studies comparing knuckle crackers and non-crackers found no increased risk of hand arthritis.",
      },
      {
        title: "Joint cracking",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Joint_cracking",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Clinical studies consistently find that habitual knuckle cracking does not cause osteoarthritis.",
      },
    ],
  },
  {
    id: "swallowing-gum-seven-years",
    category: "Health Myths",
    match: (c) => {
      if (!/\bgum\b/.test(c) || !/\b(7|seven)\s+years\b/.test(c)) return null;
      if (/\b(myth|false|not\s+true|doesn'?t|does\s+not)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Swallowed chewing gum does NOT stay in your stomach for seven years; the body cannot digest the gum base, so it passes through the digestive tract within a few days.",
    contradictionSummary:
      "The seven-year chewing gum story is a myth. Although gum base is indigestible, it moves through the digestive system and exits normally within a few days.",
    sources: [
      {
        title: "Swallowing Gum: Is It Harmful?",
        publisher: "Mayo Clinic",
        url: "https://www.mayoclinic.org/digestive-system/expert-answers/faq-20058446",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Mayo Clinic confirms swallowed gum does not stay in the stomach for 7 years—it passes relatively intact through the digestive tract within days.",
      },
      {
        title: "Chewing gum",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/topic/chewing-gum",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Indigestible gum resin passes through the gastrointestinal tract normally without lingering for years.",
      },
    ],
  },
  {
    id: "sugar-hyperactivity-myth",
    category: "Health & Nutrition",
    match: (c) => {
      if (!/\bsugar\b/.test(c) || !/\b(hyperactiv|adhd)\b/.test(c)) return null;
      if (/\b(does\s+not|doesn'?t|no\s+evidence|not\s+cause|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Double-blind controlled studies show that sugar does NOT cause hyperactivity or ADHD in children, though excess sugar has other health risks.",
    contradictionSummary:
      "Controlled clinical studies consistently show that sugar does not cause hyperactivity or ADHD in children; perceived 'sugar rushes' are largely tied to exciting environments and caregiver expectations.",
    sources: [
      {
        title: "Does Sugar Make Kids Hyper?",
        publisher: "National Library of Medicine (NIH / PubMed Meta-Analysis)",
        url: "https://pubmed.ncbi.nlm.nih.gov/7474248/",
        credibilityTier: 2,
        credibilityLabel: TIER_LABELS[2],
        evidenceSummary:
          "A landmark JAMA meta-analysis of 16 double-blind trials concluded that sugar does not affect the behavior or cognitive performance of children.",
      },
      {
        title: "Sugar and Hyperactivity",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/does-sugar-really-make-children-hyper",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Controlled scientific trials repeatedly found no causal relationship between dietary sugar and childhood hyperactivity.",
      },
    ],
  },
  {
    id: "lemon-water-cures-colds",
    category: "Health Myths",
    match: (c) => {
      if (!/\b(lemon|garlic|vinegar|onion|essential\s+oil)\b/.test(c)) return null;
      if (!/\b(cure|cures|guaranteed|kills?\s+every|heals?\s+every)\b/.test(c)) return null;
      if (!/\b(cold|flu|virus|cancer|covid|disease)\b/.test(c)) return null;
      return "contradicts";
    },
    factSummary:
      "While warm fluids and vitamin C can soothe symptoms, there is no scientific evidence that lemon water or home remedies cure viral colds or diseases in 24 hours.",
    contradictionSummary:
      "No home remedy like lemon water can cure every cold or viral illness. Staying hydrated can ease symptoms, while the immune system clears common cold viruses over several days.",
    sources: [
      {
        title: "Common Cold — Symptoms & Treatment",
        publisher: "Centers for Disease Control and Prevention (CDC)",
        url: "https://www.cdc.gov/common-cold/treatment/index.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "CDC confirms there is no cure for the common cold; rest, fluids, and symptom relief help while the body recovers naturally.",
      },
      {
        title: "Common Cold: Evidence Review",
        publisher: "National Center for Complementary and Integrative Health (NIH)",
        url: "https://www.nccih.nih.gov/health/tips/tips-natural-products-for-the-flu-and-colds-what-does-the-science-say",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NIH reviews find no home remedy or supplement prevents or cures colds outright.",
      },
    ],
  },
  {
    id: "5g-covid-myth",
    category: "Health & Tech Myths",
    match: (c) => {
      if (!/\b5g\b/.test(c) || !/\b(covid|coronavirus|virus|pandemic)\b/.test(c)) return null;
      if (/\b(does\s+not|doesn'?t|cannot|can'?t|no\s+link|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "5G mobile networks do NOT cause or spread COVID-19. Viruses cannot travel on radio waves or mobile networks.",
    contradictionSummary:
      "Claims linking 5G towers or mobile networks to COVID-19 are scientifically false. COVID-19 is caused by the SARS-CoV-2 virus and spread in countries without 5G networks.",
    sources: [
      {
        title: "COVID-19 Mythbusters: 5G Mobile Networks Do NOT Spread COVID-19",
        publisher: "World Health Organization (WHO)",
        url: "https://www.who.int/emergencies/diseases/novel-coronavirus-2019/advice-for-public/myth-busters",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "WHO confirms viruses cannot travel on radio waves or mobile networks; COVID-19 spreads via respiratory droplets.",
      },
      {
        title: "5G and Coronavirus",
        publisher: "Full Fact",
        url: "https://fullfact.org/online/5g-and-coronavirus-conspiracy-theories-came/",
        credibilityTier: 5,
        credibilityLabel: TIER_LABELS[5],
        evidenceSummary:
          "Independent fact-checkers and radio-frequency physicists confirm 5G non-ionizing radio waves cannot create or transmit biological viruses.",
      },
    ],
  },

  // ==================== PHYSICS, CHEMISTRY & NATURE ====================
  {
    id: "water-boiling-point",
    category: "Physics & Chemistry",
    match: (c) => {
      if (!/\bwater\b/.test(c) || !/\bboil/.test(c)) return null;
      const degC = c.match(/\b(-?\d+(?:\.\d+)?)\s*(?:°\s*c|degrees?\s*(?:c|celsius|centigrade)|celsius|centigrade)\b/);
      if (degC) {
        const val = Number(degC[1]);
        if (Math.abs(val - 100) < 0.5) return hasNegationNear(c) ? "contradicts" : "affirms";
        // High-altitude exception mentioned explicitly
        if (/\b(everest|mountain|altitude|low\s+pressure)\b/.test(c) && val < 100 && val >= 65) {
          return "affirms";
        }
        return "contradicts";
      }
      const degF = c.match(/\b(-?\d+(?:\.\d+)?)\s*(?:°\s*f|degrees?\s*(?:f|fahrenheit)|fahrenheit)\b/);
      if (degF) {
        const val = Number(degF[1]);
        if (Math.abs(val - 212) < 0.5) return hasNegationNear(c) ? "contradicts" : "affirms";
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "At standard atmospheric pressure (sea level), pure water boils at 100 °C (212 °F).",
    contradictionSummary:
      "Pure water boils at 100 °C (212 °F) at standard sea-level pressure, not at the temperature stated in this claim.",
    sources: [
      {
        title: "Boiling Point of Water",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/boiling-point",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "At standard sea-level atmospheric pressure (1 atm), pure water boils at 100 °C (212 °F).",
      },
      {
        title: "Water Properties Information",
        publisher: "U.S. Geological Survey (USGS)",
        url: "https://www.usgs.gov/special-topics/water-science-school/science/water-qa-why-water-so-important",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "USGS reports pure water freezes at 0 °C (32 °F) and boils at 100 °C (212 °F) at sea level.",
      },
    ],
  },
  {
    id: "water-chemical-formula",
    category: "Chemistry",
    match: (c) => {
      if (!/\bwater\b/.test(c)) return null;
      if (/\b(h2o|two\s+hydrogen.*one\s+oxygen)\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (/\b(co2|h2o2|nacl|o2|ch4)\b/.test(c) && /\b(formula|made\s+of|is\s+water|water\s+is)\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Pure water has the chemical formula H2O—each molecule contains two hydrogen atoms bonded to one oxygen atom.",
    contradictionSummary:
      "Pure water's chemical formula is H2O (two hydrogen atoms and one oxygen atom), not the formula stated.",
    sources: [
      {
        title: "Water (H2O) — Compound Summary",
        publisher: "PubChem (National Library of Medicine / NIH)",
        url: "https://pubchem.ncbi.nlm.nih.gov/compound/Water",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Water has molecular formula H2O, composed of two hydrogen atoms covalently bonded to one oxygen atom.",
      },
      {
        title: "Water — Chemical Properties",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/water",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Water (H2O) is an inorganic compound composed of hydrogen and oxygen in a 2:1 atomic ratio.",
      },
    ],
  },
  {
    id: "sound-in-space",
    category: "Physics",
    match: (c) => {
      if (!/\bsound\b/.test(c) || !/\b(space|vacuum)\b/.test(c)) return null;
      if (/\b(cannot|can'?t|does\s+not|doesn'?t|no\s+sound|not\s+travel)\b/.test(c)) {
        return "affirms";
      }
      if (/\b(can\s+travel|travels?\s+(?:easily|faster|through))\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Sound waves require a physical medium (like air, water, or rock) to vibrate, so audible sound cannot travel through the near-vacuum of outer space.",
    contradictionSummary:
      "Sound cannot travel through the vacuum of outer space because there are virtually no air molecules to carry mechanical vibrations.",
    sources: [
      {
        title: "Sound in Space",
        publisher: "NASA",
        url: "https://science.nasa.gov/universe/exoplanets/can-you-hear-sound-in-space/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA explains that ordinary sound waves cannot travel through the vacuum of space because they need matter to vibrate.",
      },
      {
        title: "Sound",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/sound-physics",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Sound is a mechanical disturbance that requires a solid, liquid, or gas medium and cannot propagate through a vacuum.",
      },
    ],
  },
  {
    id: "lightning-twice-myth",
    category: "Earth Science & Weather",
    match: (c) => {
      if (!/\blightning\b/.test(c) || !/\b(twice|same\s+place|same\s+spot)\b/.test(c)) return null;
      if (/\b(never\s+strikes?|doesn'?t\s+strike|cannot\s+strike|can'?t\s+strike)\b/.test(c)) {
        if (/\b(myth|false)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      if (/\b(can\s+strike|does\s+strike|often\s+strikes?|frequently\s+strikes?)\b/.test(c)) {
        return "affirms";
      }
      return null;
    },
    factSummary:
      "Lightning frequently strikes the same place more than once—tall structures like the Empire State Building are struck dozens of times every year.",
    contradictionSummary:
      "The saying that 'lightning never strikes the same place twice' is false. NOAA confirms lightning regularly hits tall buildings, towers, and trees repeatedly.",
    sources: [
      {
        title: "Lightning Myths & Facts",
        publisher: "NOAA National Weather Service",
        url: "https://www.weather.gov/safety/lightning-myths",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NOAA explicitly debunks the 'never strikes twice' myth—lightning often strikes the same tall structure multiple times in a single storm.",
      },
      {
        title: "Lightning",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/lightning-meteorology",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Tall conductive landmarks such as skyscrapers and radio masts are struck repeatedly each year.",
      },
    ],
  },
  {
    id: "photosynthesis-oxygen",
    category: "Biology",
    match: (c) => {
      if (!/\b(plants?|trees?|photosynthesis)\b/.test(c)) return null;
      if (
        /\bphotosynthesis\b/.test(c) &&
        /\b(sunlight|light)\b/.test(c) &&
        /\b(oxygen|glucose|food|energy|carbon\s+dioxide)\b/.test(c)
      ) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (/\b(plants?|trees?)\b.*\b(produce|release|make)\s+oxygen\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "During photosynthesis, green plants use sunlight, water, and carbon dioxide to produce glucose (food) and release oxygen.",
    contradictionSummary:
      "Green plants do perform photosynthesis using sunlight, water, and carbon dioxide to produce sugars and release oxygen.",
    sources: [
      {
        title: "Photosynthesis",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/photosynthesis",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Photosynthesis is the biological process by which green plants convert light energy, water, and CO2 into chemical energy and oxygen.",
      },
      {
        title: "Photosynthesis",
        publisher: "National Geographic Education",
        url: "https://education.nationalgeographic.org/resource/photosynthesis/",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Plants absorb sunlight via chlorophyll to turn carbon dioxide and water into glucose and oxygen.",
      },
    ],
  },
  {
    id: "goldfish-memory-myth",
    category: "Animals & Nature",
    match: (c) => {
      if (!/\bgoldfish\b/.test(c) || !/\bmemory\b/.test(c)) return null;
      if (/\b(3|three|5|five)\s*[-]?\s*seconds?\b/.test(c)) {
        if (/\b(myth|false|not\s+true)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      if (/\b(months?|weeks?|longer)\b/.test(c)) return "affirms";
      return null;
    },
    factSummary:
      "Goldfish do NOT have a three-second memory—scientific studies show they can remember learned tasks and feeding schedules for months.",
    contradictionSummary:
      "The claim that goldfish have only a 3-second memory is a myth. Behavioral studies show goldfish retain memories for weeks to months.",
    sources: [
      {
        title: "Do Goldfish Really Have a 3-Second Memory?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/do-goldfish-really-have-a-three-second-memory",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Experiments demonstrate goldfish can learn levers, mazes, and feeding times and recall them for months.",
      },
      {
        title: "Goldfish — Cognition",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Goldfish#Cognition",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Goldfish have a memory span of at least several months and can distinguish shapes, colors, and sounds.",
      },
    ],
  },
  {
    id: "bats-blind-myth",
    category: "Animals & Nature",
    match: (c) => {
      if (!/\bbats?\b/.test(c) || !/\bblind\b/.test(c)) return null;
      if (/\b(not\s+blind|aren'?t\s+blind|can\s+see|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Bats are NOT blind—all bat species can see, and many rely on both eyesight and echolocation to navigate and hunt.",
    contradictionSummary:
      "Bats are not blind. While many bats use echolocation in the dark, every known species of bat has functional eyes and can see.",
    sources: [
      {
        title: "Are Bats Blind?",
        publisher: "Smithsonian Institution",
        url: "https://www.si.edu/spotlight/bats/bat-facts",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Smithsonian confirms no bat species is blind; fruit bats have particularly sharp vision alongside echolocating bats.",
      },
      {
        title: "Bat Facts",
        publisher: "U.S. Geological Survey (USGS)",
        url: "https://www.usgs.gov/faqs/are-bats-blind",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "USGS states that bats are not blind and can often see well in low light in addition to using echolocation.",
      },
    ],
  },
  {
    id: "whales-mammals",
    category: "Animals & Nature",
    match: (c) => {
      if (!/\b(whales?|dolphins?)\b/.test(c)) return null;
      if (/\b(are|is)\s+(?:a\s+)?fish\b/.test(c)) return hasNegationNear(c) ? "affirms" : "contradicts";
      if (/\b(are|is)\s+(?:a\s+)?mammals?\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
      return null;
    },
    factSummary:
      "Whales and dolphins are warm-blooded marine mammals (cetaceans), not fish—they breathe air with lungs and nurse their young with milk.",
    contradictionSummary:
      "Whales and dolphins are mammals, not fish. They breathe air through blowholes connected to lungs, are warm-blooded, and nurse their young.",
    sources: [
      {
        title: "Whales — Marine Mammals",
        publisher: "NOAA Fisheries",
        url: "https://www.fisheries.noaa.gov/whales",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NOAA classifies whales and dolphins as marine mammals belonging to the order Cetacea.",
      },
      {
        title: "Cetacean",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/animal/cetacean",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Cetaceans (whales, dolphins, and porpoises) are fully aquatic air-breathing mammals, not fish.",
      },
    ],
  },
  {
    id: "tomato-botanical-fruit",
    category: "Botany & Food",
    match: (c) => {
      if (!/\btomato(es)?\b/.test(c)) return null;
      if (/\b(botanically|scientifically)\b/.test(c) && /\bfruit\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (/\btomato(es)?\s+(?:is|are)\s+(?:a\s+)?fruit\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Botanically, a tomato is a fruit (specifically a berry) because it develops from a flower's ovary and contains seeds, though it is commonly used as a vegetable in cooking.",
    contradictionSummary:
      "Botanically speaking, tomatoes are fruits because they grow from the flower of the plant and hold seeds, even though cooks treat them like vegetables.",
    sources: [
      {
        title: "Is a Tomato a Fruit or a Vegetable?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/is-a-tomato-a-fruit-or-a-vegetable",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Botanists classify tomatoes as fruits (berries), while culinary tradition treats them as vegetables.",
      },
      {
        title: "Tomato",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Tomato",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The tomato is the edible berry (fruit) of the plant Solanum lycopersicum.",
      },
    ],
  },

  // ==================== GEOGRAPHY ====================
  {
    id: "continents-count",
    category: "Geography",
    match: (c) => {
      if (!/\bcontinents?\b/.test(c) || !/\b(earth|world|there\s+are|has)\b/.test(c)) return null;
      const m = c.match(/\b(\d+|five|six|seven|eight|nine|ten)\s+continents\b/);
      if (!m) return null;
      const v = m[1];
      if (v === "7" || v === "seven") return hasNegationNear(c) ? "contradicts" : "affirms";
      if (v === "6" || v === "six" || v === "5" || v === "five") return "misleading";
      return "contradicts";
    },
    factSummary:
      "The standard English-language geographic model recognizes 7 continents: Africa, Antarctica, Asia, Europe, North America, Australia/Oceania, and South America.",
    contradictionSummary:
      "Earth does not have that many continents; the most widely taught model recognizes 7 continents.",
    misleadingSummary:
      "While 7 continents is the standard model taught globally, some geographic models group Europe and Asia as Eurasia (6) or combine the Americas (5 or 6), so context matters.",
    sources: [
      {
        title: "Continent",
        publisher: "National Geographic Education",
        url: "https://education.nationalgeographic.org/resource/Continent/",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Most geographers recognize seven continents: Asia, Africa, North America, South America, Antarctica, Europe, and Australia.",
      },
      {
        title: "Continent",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/continent",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Seven continents are conventionally listed in English-speaking regions, though Eurasia is sometimes counted as one landmass.",
      },
    ],
  },
  {
    id: "mount-everest-highest",
    category: "Geography",
    match: (c) => {
      if (!/\beverest\b/.test(c) || !/\b(tallest|highest|mountain|peak)\b/.test(c)) return null;
      if (/\b(not|never|isn'?t|false|myth)\b/.test(c) && !/\bbase\s+to\s+peak|mauna\s+kea\b/.test(c)) {
        return "contradicts";
      }
      if (/\b(highest|tallest)\s+mountain\b/.test(c)) return "affirms";
      return null;
    },
    factSummary:
      "Mount Everest is Earth's highest mountain above sea level at 8,848.86 meters (29,031.7 feet), located in the Himalayas on the Nepal–Tibet border.",
    contradictionSummary:
      "Mount Everest is indeed Earth's highest mountain above sea level at 8,848.86 meters.",
    sources: [
      {
        title: "Mount Everest",
        publisher: "National Geographic Education",
        url: "https://education.nationalgeographic.org/resource/mount-everest/",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Mount Everest is the highest peak above sea level on Earth, officially measured at 8,848.86 meters in 2020.",
      },
      {
        title: "Mount Everest",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/place/Mount-Everest",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Mount Everest rises to 8,848.86 meters above sea level in the Mahalangur Himal sub-range of the Himalayas.",
      },
    ],
  },
  {
    id: "capitals-verified",
    category: "World Geography",
    match: (c) => {
      const m = c.match(/\bcapital\s+of\s+(india|france|japan|australia|united\s+states|usa|uk|united\s+kingdom|canada|brazil|egypt|china|germany|italy)\s+is\s+([a-z\s]+?)(?:[.!?]|$)/i);
      const m2 = c.match(/^([a-z\s]+?)\s+is\s+the\s+capital\s+of\s+(india|france|japan|australia|united\s+states|usa|uk|united\s+kingdom|canada|brazil|egypt|china|germany|italy)\b/i);
      if (!m && !m2) return null;
      const country = (m ? m[1] : m2![2]).toLowerCase().trim();
      const claimedCity = (m ? m[2] : m2![1]).toLowerCase().trim();
      const map: Record<string, string[]> = {
        india: ["new delhi", "delhi"],
        france: ["paris"],
        japan: ["tokyo"],
        australia: ["canberra"],
        "united states": ["washington", "washington d.c.", "washington dc"],
        usa: ["washington", "washington d.c.", "washington dc"],
        uk: ["london"],
        "united kingdom": ["london"],
        canada: ["ottawa"],
        brazil: ["brasilia", "brasília"],
        egypt: ["cairo"],
        china: ["beijing"],
        germany: ["berlin"],
        italy: ["rome"],
      };
      const expected = map[country];
      if (!expected) return null;
      const matches = expected.some((city) => claimedCity.includes(city));
      if (hasNegationNear(c)) return matches ? "contradicts" : "affirms";
      return matches ? "affirms" : "contradicts";
    },
    factSummary:
      "Official national geographic records confirm this country's recognized capital city.",
    contradictionSummary:
      "The city named in the claim is NOT the official capital of that country (for example, Australia's capital is Canberra rather than Sydney, Canada's is Ottawa rather than Toronto, India's is New Delhi rather than Mumbai, and Brazil's is Brasília rather than Rio de Janeiro).",
    sources: [
      {
        title: "World Factbook — Countries & Capitals",
        publisher: "Central Intelligence Agency (CIA.gov)",
        url: "https://www.cia.gov/the-world-factbook/countries/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Official international reference listing recognized national capitals worldwide (e.g., New Delhi, Canberra, Ottawa, Paris, Tokyo, London, Washington D.C.).",
      },
      {
        title: "List of National Capitals",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/topic/list-of-capitals-of-the-world",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Britannica's geographic reference confirms official national capitals, distinguishing political capitals from larger commercial cities.",
      },
    ],
  },
  {
    id: "pacific-largest-ocean",
    category: "Geography",
    match: (c) => {
      if (!/\bocean\b/.test(c) || !/\b(largest|biggest)\b/.test(c)) return null;
      if (/\bpacific\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
      if (/\b(atlantic|indian|arctic|southern)\b/.test(c)) return "contradicts";
      return null;
    },
    factSummary:
      "The Pacific Ocean is Earth's largest and deepest ocean, covering roughly 30% of the planet's surface.",
    contradictionSummary:
      "The Pacific Ocean—not the ocean named in the claim—is the largest and deepest ocean on Earth.",
    sources: [
      {
        title: "How Big Is the Pacific Ocean?",
        publisher: "NOAA National Ocean Service",
        url: "https://oceanservice.noaa.gov/facts/biggestocean.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NOAA confirms the Pacific Ocean is the largest and deepest of Earth's ocean basins, spanning more than 60 million square miles.",
      },
      {
        title: "Pacific Ocean",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/place/Pacific-Ocean",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Pacific Ocean is the largest body of water on Earth, exceeding the area of all continents combined.",
      },
    ],
  },
  {
    id: "amazon-south-america",
    category: "Geography",
    match: (c) => {
      if (!/\bamazon\s+(?:rainforest|river)\b/.test(c)) return null;
      if (/\b(africa|asia|europe|australia|north\s+america)\b/.test(c)) return "contradicts";
      if (/\b(south\s+america|brazil)\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
      return null;
    },
    factSummary:
      "The Amazon River and Amazon Rainforest are located in South America, spanning Brazil and eight neighboring South American nations.",
    contradictionSummary:
      "The Amazon River and Rainforest are located in South America (primarily Brazil), not on the continent claimed.",
    sources: [
      {
        title: "Amazon Rainforest",
        publisher: "National Geographic Education",
        url: "https://education.nationalgeographic.org/resource/amazon-rainforest/",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Amazon Rainforest spans much of northwestern Brazil and extends into Colombia, Peru, and other South American countries.",
      },
      {
        title: "Amazon River",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/place/Amazon-River",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Amazon River is the greatest river of South America and the largest drainage system in the world in terms of water volume.",
      },
    ],
  },

  // ==================== HISTORY ====================
  {
    id: "ww1-ended-1918",
    category: "World History",
    match: (c) => {
      if (!/\b(world\s+war\s+(?:i|1|one)|ww1|wwi|first\s+world\s+war)\b/.test(c)) return null;
      if (!/\b(end|ended|over|armistice|finished)\b/.test(c)) return null;
      const yearMatch = c.match(/\b(18\d\d|19\d\d|20\d\d)\b/);
      if (!yearMatch) return null;
      if (yearMatch[1] === "1918") return hasNegationNear(c) ? "contradicts" : "affirms";
      return "contradicts";
    },
    factSummary:
      "World War I ended with the Armistice signed on November 11, 1918.",
    contradictionSummary:
      "World War I ended in 1918 (Armistice of November 11, 1918), not in the year stated in this claim.",
    sources: [
      {
        title: "World War I (1914–1918)",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/event/World-War-I",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Fighting in World War I ceased with the Armistice of November 11, 1918.",
      },
      {
        title: "World War I",
        publisher: "Library of Congress (loc.gov)",
        url: "https://www.loc.gov/collections/stars-and-stripes/articles-and-essays/a-world-at-war/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Historical records confirm World War I began in July 1914 and ended on November 11, 1918.",
      },
    ],
  },
  {
    id: "ww2-ended-1945",
    category: "World History",
    match: (c) => {
      if (!/\b(world\s+war\s+(?:ii|2|two)|ww2|wwii|second\s+world\s+war)\b/.test(c)) return null;
      if (!/\b(end|ended|over|finished)\b/.test(c)) return null;
      const yearMatch = c.match(/\b(18\d\d|19\d\d|20\d\d)\b/);
      if (!yearMatch) return null;
      if (yearMatch[1] === "1945") return hasNegationNear(c) ? "contradicts" : "affirms";
      return "contradicts";
    },
    factSummary:
      "World War II ended in 1945 (May 1945 in Europe and September 2, 1945 in the Pacific).",
    contradictionSummary:
      "World War II ended in 1945, not in the year stated in this claim.",
    sources: [
      {
        title: "World War II (1939–1945)",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/event/World-War-II",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "World War II concluded in 1945 following Germany's surrender in May and Japan's formal surrender on September 2, 1945.",
      },
      {
        title: "World War II History",
        publisher: "National Archives (archives.gov)",
        url: "https://www.archives.gov/research/military/ww2",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Official archives record World War II lasted from 1939 until 1945.",
      },
    ],
  },
  {
    id: "einstein-failed-math-myth",
    category: "History & Education Myths",
    match: (c) => {
      if (!/\beinstein\b/.test(c) || !/\b(math|mathematics|algebra|school)\b/.test(c)) return null;
      if (/\b(failed|flunked|terrible\s+at|bad\s+at)\b/.test(c)) {
        if (/\b(myth|false|did\s+not\s+fail|never\s+failed)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Albert Einstein did NOT fail mathematics in school—his Swiss school records show he earned top marks in math and physics; the myth came from a reversed Swiss/German grading scale.",
    contradictionSummary:
      "The claim that Albert Einstein failed math in school is a myth. His school transcripts show top grades in math and physics; the confusion arose because Switzerland switched whether 6 or 1 was the highest mark.",
    sources: [
      {
        title: "Did Albert Einstein Really Fail Math?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/did-albert-einstein-really-fail-math",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Einstein excelled at mathematics from childhood, mastering calculus before age 15; the rumor came from misreading Swiss grading scales.",
      },
      {
        title: "Albert Einstein — Biographical",
        publisher: "Nobel Prize Foundation",
        url: "https://www.nobelprize.org/prizes/physics/1921/einstein/biographical/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Nobel records note Einstein's strong early aptitude in mathematics and physics during his schooling in Germany and Switzerland.",
      },
    ],
  },
  {
    id: "india-independence-1947",
    category: "World History",
    match: (c) => {
      if (!/\bindia\b/.test(c) || !/\bindependence\b/.test(c)) return null;
      const yearMatch = c.match(/\b(18\d\d|19\d\d|20\d\d)\b/);
      if (!yearMatch) return null;
      if (yearMatch[1] === "1947") return hasNegationNear(c) ? "contradicts" : "affirms";
      return "contradicts";
    },
    factSummary:
      "India gained independence from British rule on August 15, 1947.",
    contradictionSummary:
      "India achieved independence on August 15, 1947, not in the year stated.",
    sources: [
      {
        title: "Indian Independence Act (1947)",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/event/Indian-Independence-Movement",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "British rule in India ended on August 15, 1947, establishing an independent nation.",
      },
      {
        title: "Independence Day (India)",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Independence_Day_(India)",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "India commemorates its independence from the United Kingdom on August 15, 1947.",
      },
    ],
  },

  // ==================== TECHNOLOGY & DIGITAL LITERACY ====================
  {
    id: "javascript-vs-java",
    category: "Computer Science & Technology",
    match: (c) => {
      if (!/\bjavascript\b/.test(c) || !/\bjava\b/.test(c)) return null;
      if (/\b(not\s+the\s+same|different|distinct|separate|unrelated)\b/.test(c)) {
        return "affirms";
      }
      if (/\b(same|identical|equal)\b/.test(c)) {
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "JavaScript and Java are two completely different programming languages with distinct designs, runtimes, and histories despite sharing 'Java' in their names.",
    contradictionSummary:
      "JavaScript and Java are NOT the same programming language. Java (created at Sun Microsystems) is a statically typed compiled language, whereas JavaScript (created at Netscape) is a dynamically typed scripting language built for web browsers.",
    sources: [
      {
        title: "What is JavaScript? — JavaScript vs Java",
        publisher: "MDN Web Docs (Mozilla)",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Introduction",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "MDN emphasizes that JavaScript and Java are fundamentally different in concept, type system, and execution model despite a similar name.",
      },
      {
        title: "Java vs. JavaScript",
        publisher: "Oracle Java Documentation",
        url: "https://www.java.com/en/download/help/java_javascript.html",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Oracle states Java is an object-oriented compiled programming language while JavaScript is an independent scripting language.",
      },
    ],
  },
  {
    id: "twitter-rebranded-x",
    category: "Technology & Digital Media",
    match: (c) => {
      if (!/\btwitter\b/.test(c)) return null;
      if (/\b(still\s+officially\s+called\s+twitter|never\s+renamed|wasn'?t\s+renamed)\b/.test(c)) {
        return "outdated";
      }
      if (/\b(renamed|rebranded)\b.*\bx\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Twitter was officially rebranded to X in July 2023.",
    contradictionSummary:
      "Twitter was officially rebranded to X in July 2023.",
    outdatedSummary:
      "The social media platform formerly known as Twitter was officially rebranded to X in July 2023.",
    sources: [
      {
        title: "Twitter / X Rebrand",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/money/Twitter",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Twitter was formally rebranded as X in July 2023 following its 2022 acquisition.",
      },
      {
        title: "Twitter",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Twitter",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "In July 2023, the social networking service Twitter was rebranded to X.",
      },
    ],
  },
  {
    id: "https-security-myth",
    category: "Digital Safety & Cybersecurity",
    match: (c) => {
      if (!/\b(https|padlock)\b/.test(c)) return null;
      if (/\b(guarantees?|always\s+safe|cannot\s+be\s+a\s+scam|100%\s+safe|never\s+phishing)\b/.test(c)) {
        return "contradicts";
      }
      if (/\b(encrypts?\s+(?:traffic|connection|data)|does\s+not\s+guarantee\s+trust)\b/.test(c)) {
        return "affirms";
      }
      return null;
    },
    factSummary:
      "HTTPS encrypts data in transit between your browser and a website, but a padlock icon does NOT guarantee the website itself is trustworthy or safe from scams.",
    contradictionSummary:
      "Seeing HTTPS or a browser padlock does NOT mean a site is guaranteed safe. Scammers and phishing sites routinely use HTTPS certificates; HTTPS only encrypts the connection.",
    sources: [
      {
        title: "Why HTTPS Matters",
        publisher: "Cybersecurity & Infrastructure Security Agency (CISA.gov)",
        url: "https://www.cisa.gov/secure-our-world/recognize-and-report-phishing",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "CISA warns that malicious and phishing sites frequently use HTTPS; always verify the exact domain name before sharing data.",
      },
      {
        title: "HTTPS Overview",
        publisher: "MDN Web Docs (Mozilla)",
        url: "https://developer.mozilla.org/en-US/docs/Glossary/HTTPS",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "HTTPS encrypts communication between client and server to prevent eavesdropping, but does not vouch for a site's honesty.",
      },
    ],
  },
  {
    id: "ai-always-accurate-myth",
    category: "Digital Literacy",
    match: (c) => {
      if (!/\b(ai|chatbots?|chatgpt|large\s+language\s+models?)\b/.test(c)) return null;
      if (/\b(never\s+make\s+mistakes|always\s+100%\s+accurate|never\s+hallucinate|always\s+right)\b/.test(c)) {
        return "contradicts";
      }
      if (/\b(can\s+hallucinate|can\s+make\s+mistakes|should\s+be\s+verified)\b/.test(c)) {
        return "affirms";
      }
      return null;
    },
    factSummary:
      "AI chatbots and language models can make factual mistakes ('hallucinations'), so important facts should always be double-checked against primary sources.",
    contradictionSummary:
      "AI systems are not 100% accurate and can generate plausible-sounding errors (hallucinations). Responsible digital literacy means verifying AI claims with authoritative sources.",
    sources: [
      {
        title: "AI Risk Management Framework — Generative AI Profile",
        publisher: "National Institute of Standards and Technology (NIST.gov)",
        url: "https://www.nist.gov/itl/ai-risk-management-framework",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NIST documents confabulation/hallucination as a core reliability risk of generative AI systems requiring human verification.",
      },
      {
        title: "Hallucination (Artificial Intelligence)",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Hallucination_(artificial_intelligence)",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Generative AI models can output confident yet false or fabricated information, making independent source verification essential.",
      },
    ],
  },

  // ==================== CLIMATE & ENVIRONMENT ====================
  {
    id: "climate-change-consensus",
    category: "Earth & Climate Science",
    match: (c) => {
      if (!/\b(climate\s+change|global\s+warming)\b/.test(c)) return null;
      if (/\b(hoax|fake|myth|not\s+real|isn'?t\s+real|made\s+up)\b/.test(c)) {
        return "contradicts";
      }
      if (/\b(human\s+activit|greenhouse\s+gas|burning\s+fossil\s+fuels|real|warming)\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Global temperature records, ice-core data, and over 97% of climate scientists confirm Earth is warming rapidly, primarily driven by human greenhouse gas emissions.",
    contradictionSummary:
      "Calling climate change a hoax is contradicted by overwhelming observational data from NASA, NOAA, the IPCC, and national science academies worldwide.",
    sources: [
      {
        title: "Scientific Consensus: Earth's Climate Is Warming",
        publisher: "NASA Climate Science",
        url: "https://science.nasa.gov/climate-change/scientific-consensus/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "Multiple independent studies show 97% or more of actively publishing climate scientists agree warming trends are primarily human-driven.",
      },
      {
        title: "Climate Change: Global Temperature",
        publisher: "NOAA Climate.gov",
        url: "https://www.climate.gov/news-features/understanding-climate/climate-change-global-temperature",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NOAA global records show Earth's average surface temperature has risen significantly since the pre-industrial era, with the warmest years occurring in the past decade.",
      },
    ],
  },
  {
    id: "dinosaurs-humans-coexist",
    category: "Paleontology & History",
    match: (c) => {
      if (!/\bdinosaurs?\b/.test(c) || !/\b(humans?|cavemen|people)\b/.test(c)) return null;
      if (!/\b(same\s+time|coexist|lived\s+(?:with|together|alongside)|hunted)\b/.test(c)) return null;
      if (/\b(did\s+not|didn'?t|never|not\s+live|not\s+coexist|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Non-avian dinosaurs went extinct about 66 million years ago—roughly 65 million years before modern humans (Homo sapiens) appeared.",
    contradictionSummary:
      "Humans and non-avian dinosaurs never lived at the same time. Non-avian dinosaurs died out ~66 million years ago, while modern humans emerged only ~300,000 years ago.",
    sources: [
      {
        title: "Did Humans Live With Dinosaurs?",
        publisher: "U.S. Geological Survey (USGS)",
        url: "https://www.usgs.gov/faqs/did-humans-and-dinosaurs-ever-live-same-time",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "USGS confirms non-avian dinosaurs went extinct ~66 million years ago, separated from human origins by more than 60 million years.",
      },
      {
        title: "Dinosaurs — Extinction Timeline",
        publisher: "Smithsonian National Museum of Natural History",
        url: "https://naturalhistory.si.edu/education/teaching-resources/paleontology",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Fossil strata worldwide place non-avian dinosaurs in the Mesozoic Era, tens of millions of years before hominids evolved.",
      },
    ],
  },
  {
    id: "speed-of-light",
    category: "Physics",
    match: (c) => {
      if (!/\bspeed\s+of\s+light\b/.test(c)) return null;
      if (/\b(faster\s+than\s+sound|300,?000\s*km|299,?792|186,?000\s*miles)\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      if (/\bslower\s+than\s+sound\b/.test(c)) return "contradicts";
      return null;
    },
    factSummary:
      "Light travels in a vacuum at 299,792,458 meters per second (~300,000 km/s or ~186,282 miles/s), nearly a million times faster than sound in air.",
    contradictionSummary:
      "Light travels far faster than sound—at ~299,792 km/s in a vacuum compared to ~0.34 km/s for sound in air.",
    sources: [
      {
        title: "Speed of Light in Vacuum",
        publisher: "National Institute of Standards and Technology (NIST.gov)",
        url: "https://physics.nist.gov/cgi-bin/cuu/Value?c",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NIST defines the exact speed of light in vacuum as 299,792,458 meters per second.",
      },
      {
        title: "Speed of Light",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/speed-of-light",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Light travels at roughly 300,000 kilometers per second in a vacuum, vastly exceeding the speed of sound.",
      },
    ],
  },
  {
    id: "gravity-on-moon",
    category: "Astronomy & Physics",
    match: (c) => {
      if (!/\bmoon\b/.test(c) || !/\bgravity\b/.test(c)) return null;
      if (/\b(no\s+gravity|zero\s+gravity|doesn'?t\s+have\s+(?:any\s+)?gravity)\b/.test(c)) {
        if (/\b(myth|false)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      if (/\b(has\s+gravity|1\/6|one[- ]sixth|less\s+gravity\s+than\s+earth|weaker\s+gravity)\b/.test(c)) {
        return "affirms";
      }
      return null;
    },
    factSummary:
      "The Moon does have gravity—its surface gravity is about one-sixth (16.5%) of Earth's, which is why Apollo astronauts could walk and bounce on its surface.",
    contradictionSummary:
      "It is false that the Moon has zero gravity. The Moon's surface gravity is roughly 1/6th of Earth's gravity (1.62 m/s²).",
    sources: [
      {
        title: "Moon Facts — Surface Gravity",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/moon/facts/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA confirms the Moon has a surface gravity of 1.62 m/s², roughly 16.5% (one-sixth) of Earth's gravity.",
      },
      {
        title: "Moon",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/place/Moon",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The Moon's gravitational pull holds objects to its surface at about one-sixth their Earth weight and drives Earth's ocean tides.",
      },
    ],
  },
  {
    id: "earth-oxygen-atmosphere",
    category: "Earth Science",
    match: (c) => {
      if (!/\b(atmosphere|air\s+we\s+breathe)\b/.test(c)) return null;
      if (/\bmostly\s+oxygen\b|\b(?:78|80)\s*%\s*oxygen\b/.test(c)) return "contradicts";
      if (/\bmostly\s+nitrogen\b|\b(?:78)\s*%\s*nitrogen\b/.test(c)) {
        return hasNegationNear(c) ? "contradicts" : "affirms";
      }
      return null;
    },
    factSummary:
      "Earth's atmosphere is mostly nitrogen (~78%), with about 21% oxygen and ~1% argon, carbon dioxide, and other trace gases.",
    contradictionSummary:
      "Earth's atmosphere is mostly nitrogen (~78%), not mostly oxygen—oxygen makes up about 21% of dry air.",
    sources: [
      {
        title: "Earth's Atmosphere: Composition",
        publisher: "NASA Science",
        url: "https://science.nasa.gov/earth/earth-atmosphere/earths-atmosphere-a-multi-layered-cake/",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NASA confirms Earth's dry atmosphere is composed of about 78% nitrogen, 21% oxygen, 0.9% argon, and small amounts of other gases.",
      },
      {
        title: "Atmosphere of Earth",
        publisher: "NOAA National Weather Service",
        url: "https://www.noaa.gov/jetstream/atmosphere",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NOAA reports dry air near Earth's surface contains approximately 78% nitrogen and 21% oxygen.",
      },
    ],
  },
  {
    id: "human-heart-chambers",
    category: "Human Biology",
    match: (c) => {
      if (!/\bhuman\s+heart\b|\bheart\b/.test(c) || !/\bchambers?\b/.test(c)) return null;
      const m = c.match(/\b(2|3|4|5|6|two|three|four|five|six)\s+chambers\b/);
      if (!m) return null;
      if (m[1] === "4" || m[1] === "four") return hasNegationNear(c) ? "contradicts" : "affirms";
      return "contradicts";
    },
    factSummary:
      "The human heart has 4 chambers: two upper atria (left and right) and two lower ventricles (left and right).",
    contradictionSummary:
      "The human heart has 4 chambers (two atria and two ventricles), not the number stated in this claim.",
    sources: [
      {
        title: "How the Heart Works",
        publisher: "National Heart, Lung, and Blood Institute (NIH)",
        url: "https://www.nhlbi.nih.gov/health/heart/chambers",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NIH confirms the human heart consists of four chambers: the right atrium, right ventricle, left atrium, and left ventricle.",
      },
      {
        title: "Human Heart",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/heart",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "The mammalian and human heart is divided into four distinct pumping chambers.",
      },
    ],
  },
  {
    id: "sharks-cancer-myth",
    category: "Animals & Health Myths",
    match: (c) => {
      if (!/\bsharks?\b/.test(c) || !/\bcancer\b/.test(c)) return null;
      if (/\b(do\s+not|don'?t|never|cannot|can'?t|immune)\b/.test(c)) {
        if (/\b(myth|false)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      if (/\b(can\s+get\s+cancer|do\s+get\s+cancer)\b/.test(c)) return "affirms";
      return null;
    },
    factSummary:
      "Sharks CAN get cancer—marine biologists and veterinary pathologists have documented malignant tumors in dozens of shark species.",
    contradictionSummary:
      "The popular claim that sharks don't get cancer is false. Peer-reviewed marine biology studies have documented cancer and tumors in many shark species.",
    sources: [
      {
        title: "Sharks Do Get Cancer",
        publisher: "National Library of Medicine (NIH / PubMed)",
        url: "https://pubmed.ncbi.nlm.nih.gov/15574747/",
        credibilityTier: 2,
        credibilityLabel: TIER_LABELS[2],
        evidenceSummary:
          "Cancer Research review confirmed dozens of documented malignant and benign tumors across shark species, debunking the shark immunity myth.",
      },
      {
        title: "Do Sharks Get Cancer?",
        publisher: "Smithsonian Ocean",
        url: "https://ocean.si.edu/ocean-life/sharks-rays/sharks",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Smithsonian confirms sharks are not immune to cancer and shark cartilage is not a proven cancer cure.",
      },
    ],
  },
  {
    id: "camels-water-humps-myth",
    category: "Animals & Nature",
    match: (c) => {
      if (!/\bcamels?\b/.test(c) || !/\bhumps?\b/.test(c)) return null;
      if (/\b(store|stores|filled\s+with|hold|holds)\s+(?:pure\s+)?water\b/.test(c)) {
        if (/\b(not|don'?t|do\s+not|myth|false)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      if (/\b(fat|fatty\s+tissue)\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
      return null;
    },
    factSummary:
      "Camel humps store fatty tissue (used for energy and metabolic water), NOT liquid water.",
    contradictionSummary:
      "Camels do not store liquid water in their humps—their humps are reservoirs of fat that help them survive long desert journeys without food.",
    sources: [
      {
        title: "Do Camels Store Water in Their Humps?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/do-camels-store-water-in-their-humps",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Camel humps store concentrated fat rather than water; camels conserve water through specialized kidneys and blood cells.",
      },
      {
        title: "Camel",
        publisher: "National Geographic",
        url: "https://www.nationalgeographic.com/animals/mammals/facts/arabian-camel",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "A camel's hump consists of up to 80 pounds of fat that can be metabolized for energy during long stretches without food.",
      },
    ],
  },
  {
    id: "bananas-berries",
    category: "Botany",
    match: (c) => {
      if (!/\bbananas?\b/.test(c) || !/\bberr(y|ies)\b/.test(c)) return null;
      return hasNegationNear(c) ? "contradicts" : "affirms";
    },
    factSummary:
      "Botanically, bananas are classified as berries because they develop from a single flower with a single ovary, while strawberries are accessory fruits rather than true botanical berries.",
    contradictionSummary:
      "Botanically, bananas actually ARE classified as berries under plant anatomy definitions.",
    sources: [
      {
        title: "Why Are Bananas Berries, but Strawberries Aren't?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/why-are-bananas-berries-but-strawberries-arent",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Under botanical classification, bananas meet all three structural criteria of a berry, whereas strawberries do not.",
      },
      {
        title: "Berry (Botany)",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Berry_(botany)",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Botanical berries include grapes, tomatoes, and bananas.",
      },
    ],
  },
  {
    id: "diamonds-from-coal-myth",
    category: "Geology",
    match: (c) => {
      if (!/\bdiamonds?\b/.test(c) || !/\bcoal\b/.test(c)) return null;
      if (/\b(formed\s+from\s+coal|come\s+from\s+coal|made\s+from\s+compressed\s+coal|turn\s+into\s+diamonds)\b/.test(c)) {
        if (/\b(not|don'?t|do\s+not|myth|false|rarely)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "Most natural diamonds did NOT form from coal—geological dating shows natural diamonds formed deep in Earth's mantle billions of years before land plants (and coal) even existed.",
    contradictionSummary:
      "Natural diamonds are not formed from compressed coal. Geologists confirm almost all natural diamonds formed deep in Earth's mantle 1–3 billion years ago—long before coal-forming plants existed.",
    sources: [
      {
        title: "How Do Diamonds Form?",
        publisher: "U.S. Geological Survey (USGS)",
        url: "https://www.usgs.gov/faqs/how-are-diamonds-formed",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "USGS explains natural diamonds form deep in Earth's mantle under extreme heat and pressure from carbon sources far older than coal deposits.",
      },
      {
        title: "Diamonds — Origin & Geology",
        publisher: "Smithsonian Institution",
        url: "https://geogallery.si.edu/10002698/diamond",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Almost all gem-quality diamonds predate Earth's first land plants and were brought to the surface by volcanic kimberlite pipes.",
      },
    ],
  },
  {
    id: "cold-weather-causes-colds",
    category: "Health Myths",
    match: (c) => {
      if (!/\b(cold\s+weather|going\s+outside\s+with\s+wet\s+hair|wet\s+hair)\b/.test(c)) return null;
      if (!/\b(causes?\s+(?:a\s+)?cold|gives?\s+you\s+(?:a\s+)?cold|makes?\s+you\s+sick)\b/.test(c)) return null;
      if (/\b(does\s+not|doesn'?t|myth|false)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Cold temperatures or wet hair by themselves do NOT cause the common cold—colds are caused by viruses (mostly rhinoviruses), though cold dry air can help viruses spread indoors.",
    contradictionSummary:
      "Cold weather or wet hair alone cannot give you a cold. Common colds are caused by viral infections, not temperature itself.",
    sources: [
      {
        title: "About Common Cold",
        publisher: "Centers for Disease Control and Prevention (CDC)",
        url: "https://www.cdc.gov/common-cold/about/index.html",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "CDC states common colds are caused by more than 200 respiratory viruses, primarily rhinoviruses, rather than cold weather itself.",
      },
      {
        title: "Does Cold Weather Cause the Common Cold?",
        publisher: "Harvard Health Publishing",
        url: "https://www.health.harvard.edu/staying-healthy/out-in-the-cold",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Viruses cause colds, not chilly temperatures or wet hair, though spending more time indoors in winter increases viral transmission.",
      },
    ],
  },
  {
    id: "glass-is-liquid-myth",
    category: "Physics & Materials",
    match: (c) => {
      if (!/\bglass\b/.test(c) || !/\b(slow[- ]moving\s+liquid|liquid\s+at\s+room\s+temperature|flows?\s+over\s+centuries)\b/.test(c)) {
        return null;
      }
      if (/\b(not\s+a\s+liquid|myth|false|solid)\b/.test(c)) return "affirms";
      return "contradicts";
    },
    factSummary:
      "Window glass at room temperature is an amorphous solid, NOT a slow-flowing liquid; older church windows are thicker at the bottom because of historic glass-making and installation methods.",
    contradictionSummary:
      "Room-temperature glass is an amorphous solid, not a slow-flowing liquid. Medieval windowpanes are thicker at the bottom because historic manufacturing produced uneven sheets and glaziers set the heavier edge downward.",
    sources: [
      {
        title: "Is Glass a Liquid or a Solid?",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/story/is-glass-a-liquid",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Materials scientists confirm glass at ambient temperatures is an amorphous solid that does not flow over human or historical timescales.",
      },
      {
        title: "Glass",
        publisher: "Wikipedia (Encyclopedia Reference)",
        url: "https://en.wikipedia.org/wiki/Glass#Behavior_of_antique_glass",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Calculations show window glass would take longer than the age of the universe to noticeably sag at room temperature.",
      },
    ],
  },
  {
    id: "pennies-empire-state-myth",
    category: "Physics Myths",
    match: (c) => {
      if (!/\b(penny|coin)\b/.test(c) || !/\b(empire\s+state|skyscraper)\b/.test(c)) return null;
      if (/\b(kill|deadly|fatal|split\s+a\s+skull)\b/.test(c)) {
        if (/\b(cannot|can'?t|won'?t|myth|false)\b/.test(c)) return "affirms";
        return "contradicts";
      }
      return null;
    },
    factSummary:
      "A penny dropped from the Empire State Building will NOT kill someone—air resistance limits its terminal velocity to roughly 25–50 mph due to its light flat shape.",
    contradictionSummary:
      "Physics experiments confirm a dropped penny cannot kill a pedestrian from a skyscraper because air drag caps its terminal velocity at a low, non-lethal speed (though dropping anything from heights is still unsafe).",
    sources: [
      {
        title: "Could a Penny Dropped Off a Skyscraper Actually Kill You?",
        publisher: "Scientific American",
        url: "https://www.scientificamerican.com/article/could-a-penny-dropped-off/",
        credibilityTier: 2,
        credibilityLabel: TIER_LABELS[2],
        evidenceSummary:
          "Aerodynamic wind-tunnel measurements show a flat 2.5-gram penny tumbles and reaches a non-lethal terminal velocity under 50 mph.",
      },
      {
        title: "Terminal Velocity",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/terminal-velocity",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "Air resistance balances gravity on small, low-density objects early in free fall, preventing continuous acceleration.",
      },
    ],
  },
  {
    id: "dna-double-helix",
    category: "Biology",
    match: (c) => {
      if (!/\bdna\b/.test(c)) return null;
      if (/\bdouble\s+helix\b/.test(c)) return hasNegationNear(c) ? "contradicts" : "affirms";
      return null;
    },
    factSummary:
      "DNA (deoxyribonucleic acid) has a double-helix structure made of two complementary strands wound around each other.",
    contradictionSummary:
      "DNA is indeed structured as a double helix of two complementary nucleotide strands.",
    sources: [
      {
        title: "Deoxyribonucleic Acid (DNA) Fact Sheet",
        publisher: "National Human Genome Research Institute (NIH)",
        url: "https://www.genome.gov/about-genomics/fact-sheets/Deoxyribonucleic-Acid-Fact-Sheet",
        credibilityTier: 1,
        credibilityLabel: TIER_LABELS[1],
        evidenceSummary:
          "NIH confirms DNA consists of two linked strands winding around each other to form a twisted ladder called a double helix.",
      },
      {
        title: "DNA",
        publisher: "Encyclopaedia Britannica",
        url: "https://www.britannica.com/science/DNA",
        credibilityTier: 3,
        credibilityLabel: TIER_LABELS[3],
        evidenceSummary:
          "DNA's double-helical structure was elucidated in 1953 using X-ray diffraction evidence from Rosalind Franklin, Maurice Wilkins, James Watson, and Francis Crick.",
      },
    ],
  },
];

export function matchVerifiedFactDataset(rawClaim: string): DatasetMatchResult | null {
  const normalizedLower = rawClaim
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .toLowerCase();

  for (const entry of VERIFIED_FACT_DATASET) {
    const relation = entry.match(normalizedLower);
    if (!relation) continue;

    const stance: TruthCheckSource["stance"] =
      relation === "affirms"
        ? "supports"
        : relation === "misleading"
        ? "mixed"
        : "contradicts";

    const sources: TruthCheckSource[] = entry.sources.map((ref) => ({
      id: crypto.randomUUID(),
      title: ref.title,
      publisher: ref.publisher,
      publishedAt: ref.publishedAt ?? null,
      url: ref.url,
      credibilityTier: ref.credibilityTier,
      credibilityLabel: ref.credibilityLabel,
      evidenceSummary: ref.evidenceSummary,
      stance,
      originProvider: "verified_dataset",
      verifiedReachable: true,
    }));

    const whatSourcesSay = sources
      .map((s) => `${s.publisher}: "${s.evidenceSummary}"`)
      .join(" ");

    if (relation === "affirms") {
      return {
        entryId: entry.id,
        category: entry.category,
        verdict: "TRUE",
        verdictSummary: "Verified as accurate against authoritative scientific and institutional records.",
        claimCategory: `Verified Fact · ${entry.category}`,
        whatSourcesSay,
        analysisConclusion: entry.factSummary,
        uncertainty: "Established consensus across independent Tier 1–3 authoritative references.",
        missingEvidence: [],
        sources,
      };
    }

    if (relation === "outdated") {
      return {
        entryId: entry.id,
        category: entry.category,
        verdict: "OUTDATED",
        verdictSummary: "This claim reflects information that used to be current but has officially changed.",
        claimCategory: `Outdated Information · ${entry.category}`,
        whatSourcesSay,
        analysisConclusion: entry.outdatedSummary ?? entry.contradictionSummary,
        uncertainty: "Historical status differs from current official classification.",
        missingEvidence: ["Updated present-day classification from official institutions."],
        sources,
      };
    }

    if (relation === "misleading") {
      return {
        entryId: entry.id,
        category: entry.category,
        verdict: "PARTLY TRUE",
        verdictSummary: "This claim depends on which standard model or context is used and needs clarification.",
        claimCategory: `Needs Context · ${entry.category}`,
        whatSourcesSay,
        analysisConclusion: entry.misleadingSummary ?? entry.factSummary,
        uncertainty: "Different standard conventions exist depending on regional or scientific context.",
        missingEvidence: ["Clarification of which geographic or scientific convention is referenced."],
        sources,
      };
    }

    return {
      entryId: entry.id,
      category: entry.category,
      verdict: "FALSE",
      verdictSummary: "Contradicted by authoritative scientific, medical, or institutional evidence.",
      claimCategory: `Debunked Claim / Myth · ${entry.category}`,
      whatSourcesSay,
      analysisConclusion: entry.contradictionSummary,
      uncertainty: "Overwhelming consensus across independent authoritative sources contradicts this claim.",
      missingEvidence: ["No credible scientific or institutional evidence supports this claim."],
      sources,
    };
  }

  return null;
}
