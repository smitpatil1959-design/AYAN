import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import './components/LandingPolish.css'
import { HeroFilm } from './components/HeroFilm'
import { LandingFooter } from './components/LandingFooter'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUpRight, BatteryCharging, Bike, BusFront, CarFront, Check, CheckCheck, ChevronDown, Compass, LocateFixed, MapPin, Menu, Minus, Navigation, Plus, Route, ShieldCheck, SlidersHorizontal, Truck, X, Zap } from 'lucide-react'

const vehicleOptions = [
  { name: 'Two-wheelers', short: 'Two', icon: Bike, title: 'Small footprint.\nBig possibilities.', description: 'For your daily commute, the coffee run, and the long way home. Electric scooters and motorcycles belong in the bigger picture.', tag: 'SCOOTERS & MOTORCYCLES', range: 'City streets. Open possibilities.' },
  { name: 'Three-wheelers', short: 'Three', icon: Navigation, title: 'Every ride\nmoves us forward.', description: 'Built with everyday earners in mind. A vision for easier charging decisions for electric autos, passenger vehicles, and last-mile delivery.', tag: 'PASSENGERS & LAST-MILE', range: 'More confidence in every shift.' },
  { name: 'Cars & SUVs', short: 'Four', icon: CarFront, title: 'Your everyday.\nYour great escape.', description: 'From the weekday routine to the weekend you’ve been waiting for. Your car, your charging preferences, your kind of journey.', tag: 'HATCHBACKS, SEDANS & SUVS', range: 'Take the road you’ve been thinking about.' },
  { name: 'Commercial EVs', short: 'More', icon: Truck, title: 'Bigger journeys.\nA shared direction.', description: 'Electric vans, buses, trucks, and fleet journeys deserve thoughtful planning too. AYAN’s long-term vision makes room for them all.', tag: 'VANS, BUSES & TRUCKS', range: 'A vision beyond the personal vehicle.' },
]

const features = [
  { name: 'Discover', label: 'THE RIGHT CHARGE', icon: Compass, title: 'Find your next\nperfect pit stop.', description: 'A charging stop should fit your journey. Explore the idea of finding places by connector, charging speed, and the things you want nearby.', highlights: ['Your vehicle comes first', 'Useful details, all in one place'], button: 'Explore the preview' },
  { name: 'Compare', label: 'A CLEARER CHOICE', icon: SlidersHorizontal, title: 'Good options.\nOne clear choice.', description: 'Bring price, charging speed, and the extra distance into the same conversation. A simpler way to see what works for you.', highlights: ['Look beyond the nearest pin', 'Understand the trade-offs'], button: 'Compare sample stops' },
  { name: 'Plan', label: 'THE BIGGER PICTURE', icon: Route, title: 'Less second-guessing.\nMore going.', description: 'Picture your destination, your charging breaks, and a little breathing room. Thoughtful journey planning is at the heart of what we’re building.', highlights: ['See the journey ahead', 'Make room for a backup'], button: 'Try a sample journey' },
]

const faqItems = [
  { q: 'What is AYAN?', a: 'AYAN brings charging discovery, your EV Garage, charging-cost estimates and trip planning into one place. Built around a clearer way to charge and a better way to get there.' },
  { q: 'Can I use AYAN now?', a: 'You can search the charging directory without an account. Sign in to save your vehicles and journeys. The sample journey on this landing page is illustrative. Live availability and prices depend on connected operator feeds; an unknown status does not mean a charger is available.' },
  { q: 'Is AYAN only for electric cars?', a: 'AYAN makes room for scooters, motorcycles, three-wheelers, cars, SUVs and commercial EVs. A vehicle match depends on its documented specifications and the charger details. Check the evidence before travelling.' },
  { q: 'Where can I find chargers?', a: 'Start with a city or area in India, or choose to use your device location. Directory coverage varies by source and area. Check the station details and timestamps, and confirm access and live status with the operator before travelling.' },
]

function Brand({ footer = false }: { footer?: boolean }) {
  return <a className={`brand ${footer ? 'brand-footer' : ''}`} href="#home" aria-label="AYAN home"><svg viewBox="0 0 42 42" fill="none" aria-hidden="true"><path d="M3 34 18 5h7l14 29H28L21 16l-8 18Z" fill="currentColor" /><path d="m15 27 13-6-4 9H14Z" fill="var(--ink)" /></svg><span>AYAN<span className="brand-dot">®</span></span></a>
}

function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduced = useReducedMotion()
  return <motion.div className={className} initial={reduced ? false : { opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div>
}

function RouteMap({ feature = 0, compact = false }: { feature?: number; compact?: boolean }) {
  return <div className={`route-map ${compact ? 'map-compact' : ''}`} aria-label="Illustrative map of a sample Mumbai to Pune journey">
    <svg className="map-lines" viewBox="0 0 700 510" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><pattern id={compact ? 'mapGridSmall' : 'mapGrid'} width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#8b9088" strokeOpacity=".1" strokeWidth="1" /></pattern></defs>
      <rect width="700" height="510" fill={compact ? 'url(#mapGridSmall)' : 'url(#mapGrid)'} />
      <path d="M0 0h130l25 45-17 40 24 30-18 42 28 41-32 30 8 46-42 26 24 56-32 24 12 47-36 49 14 34H0Z" fill="#b9c2b9" opacity=".45" />
      <g fill="none" stroke="#c5c5b9" strokeWidth="18" opacity=".45"><path d="M100-30 210 100 245 170 340 220 367 318 500 385 720 430"/><path d="m190 530 70-130 150-70 66-107 160-45 98-100"/><path d="M-10 280 145 250 275 302 425 220 500 50"/></g>
      <g fill="none" stroke="#eeeade" strokeWidth="5"><path d="M100-30 210 100 245 170 340 220 367 318 500 385 720 430"/><path d="m190 530 70-130 150-70 66-107 160-45 98-100"/><path d="M-10 280 145 250 275 302 425 220 500 50"/><path d="M170 0 290 75 430 110 470 240 560 320 600 530"/><path d="m0 400 125-30 90 30 210 10 90 100"/></g>
      <g fill="#b7c0ac" opacity=".55"><path d="m480 35 70-15 50 60-20 50-80-18Z"/><path d="m430 405 70 5 25 75-130 20Z"/><path d="m275 110 50-25 65 50-10 40-70-5Z"/></g>
      <path className="alternate-route" d="M208 137 244 177 272 265 375 284 425 359 532 380" fill="none" stroke="#8f9488" strokeWidth="5" strokeDasharray="7 8" opacity={feature === 2 ? 1 : .45}/>
      <path d="m208 137 42 40 90 44 26 94 71 38 95 27" fill="none" stroke="#9c8c04" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" opacity=".15"/>
      <path className="journey-path" d="m208 137 42 40 90 44 26 94 71 38 95 27" fill="none" stroke="#e0c600" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round"/>
      <circle cx="208" cy="137" r="10" fill="#262a33" stroke="#f5f2e9" strokeWidth="5"/><circle cx="532" cy="380" r="10" fill="#262a33" stroke="#f5f2e9" strokeWidth="5"/>
      <g fill="#798071" fontFamily="Arial,sans-serif" fontSize="10" letterSpacing="2"><text x="164" y="113">MUMBAI</text><text x="514" y="418">PUNE</text><text x="385" y="190">LONAVALA</text><text x="274" y="357">KHOPOLI</text></g>
      <text x="36" y="283" transform="rotate(-90 36 283)" fill="#8f9d98" fontFamily="Arial,sans-serif" fontSize="10" letterSpacing="5">ARABIAN SEA</text>
    </svg>
    <div className="map-status"><span className="status-dot"/> Journey concept <span className="map-status-separator"/> India</div>
    <div className="map-charger charger-one"><Zap size={16} fill="currentColor"/><span>{feature === 1 ? '₹18 / kWh' : 'Charge & unwind'}</span></div>
    <div className="map-charger charger-two"><Zap size={16} fill="currentColor"/><span>{feature === 2 ? 'A little backup' : 'Your next stop'}</span></div>
    <div className="map-coordinate">18.7546° N &nbsp; 73.4062° E</div>
    <span className="map-demo-label">Illustrative map · sample data</span>
    <span className="map-locate"><LocateFixed size={20}/></span>
  </div>
}

function JourneyDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [destination, setDestination] = useState('Pune')
  const [vehicle, setVehicle] = useState('Car / SUV')
  const [planned, setPlanned] = useState(false)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [])
  const isPune = destination === 'Pune'
  return <dialog ref={ref} className="journey-dialog" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }} aria-labelledby="journey-title">
    <button className="icon-button dialog-close" aria-label="Close journey preview" onClick={onClose}><X size={22}/></button>
    <span className="eyebrow"><span className="tiny-square"/> A LITTLE LOOK AHEAD</span>
    <h2 id="journey-title">Where could<br/>electric take you?</h2>
    <p className="dialog-intro">Explore a sample of the AYAN experience.</p>
    <div className="demo-notice"><Compass size={18}/><span>Interactive concept. Routes, stops, and estimates are illustrative, with no live station data.</span></div>
    <form onSubmit={e => { e.preventDefault(); setPlanned(true) }}>
      <div className="journey-fields"><label>Starting from<div className="input-wrap"><MapPin size={17}/><input aria-label="Starting from" value="Mumbai" readOnly /></div></label><ArrowDownUp className="field-connector" size={19}/><label>Heading to<div className="input-wrap"><Navigation size={17}/><select value={destination} onChange={e => {setDestination(e.target.value);setPlanned(false)}}><option>Pune</option><option>Nashik</option></select><ChevronDown size={15}/></div></label></div>
      <label className="vehicle-field">Your kind of EV<div className="input-wrap"><CarFront size={17}/><select value={vehicle} onChange={e => {setVehicle(e.target.value);setPlanned(false)}}><option>Car / SUV</option><option>Electric two-wheeler</option><option>Electric three-wheeler</option><option>Commercial EV</option></select><ChevronDown size={15}/></div></label>
      <button type="submit" className="button button-yellow dialog-submit">{planned ? 'Refresh sample journey' : 'Show my sample journey'}<ArrowUpRight size={19}/></button>
    </form>
    <AnimatePresence>{planned && <motion.div className="journey-result" initial={{opacity:0,height:0}} animate={{opacity:1,height:'auto'}} exit={{opacity:0,height:0}} aria-live="polite"><div className="result-heading"><span><CheckCheck size={18}/> A little inspiration for your next trip</span><span>DEMO</span></div><h3>Mumbai <ArrowRight size={20}/> {destination}</h3><div className="result-stats"><div><b>{isPune ? '150' : '167'}<small> km</small></b><span>Sample distance</span></div><div><b>{isPune ? '1' : '2'}<small> stops</small></b><span>Illustrative breaks</span></div><div><b>{vehicle.includes('two') ? 'Two' : vehicle.includes('three') ? 'Three' : vehicle.includes('Commercial') ? 'Fleet' : 'Four'}</b><span>Your vehicle choice</span></div></div><p>{isPune ? 'A pause near Lonavala, a cup of coffee, and the road ahead.' : 'A slower morning, a pause near Igatpuri, and a change of scenery.'} Live compatibility, charging availability, and route calculations are coming in future phases.</p></motion.div>}</AnimatePresence>
  </dialog>
}

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggle = useRef<HTMLButtonElement>(null)
  const [activeFeature, setActiveFeature] = useState(0)
  const [activeVehicle, setActiveVehicle] = useState(2)
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [journeyOpen, setJourneyOpen] = useState(false)
  const feature = features[activeFeature]
  const vehicle = vehicleOptions[activeVehicle]
  const VehicleIcon = vehicle.icon
  const openJourney = () => {setMenuOpen(false);setJourneyOpen(true)}

  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {if (event.key === 'Escape') {setMenuOpen(false);menuToggle.current?.focus()}}
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header" id="home">
      <div className="container nav-wrap"><Brand/><nav className="desktop-nav" aria-label="Main navigation"><a href="#discover">Discover AYAN</a><a href="#every-ev">For every EV</a><a href="#our-direction">Our direction<ArrowUpRight size={13}/></a></nav><div className="nav-actions"><Link className="button button-yellow nav-cta" to="/discover">Find chargers<ArrowUpRight size={17}/></Link><button ref={menuToggle} className="menu-toggle icon-button" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button></div></div>
      <AnimatePresence>{menuOpen && <motion.nav id="mobile-navigation" className="mobile-nav" aria-label="Mobile navigation" initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}><a href="#discover" onClick={()=>setMenuOpen(false)}>Discover AYAN<ArrowUpRight size={20}/></a><a href="#every-ev" onClick={()=>setMenuOpen(false)}>For every EV<ArrowUpRight size={20}/></a><a href="#our-direction" onClick={()=>setMenuOpen(false)}>Our direction<ArrowUpRight size={20}/></a><Link className="button button-yellow" to="/discover" onClick={()=>setMenuOpen(false)}>Find chargers<ArrowUpRight size={18}/></Link></motion.nav>}</AnimatePresence>
    </header>

    <main id="main">
      <section className="hero container" aria-labelledby="hero-title">
        <div className="hero-top"><Reveal><span className="eyebrow hero-eyebrow"><span className="tiny-square"/> A NEW DIRECTION FOR ELECTRIC</span><h1 id="hero-title">More journey.<br/><span>Less what if.</span><span className="headline-spark" aria-hidden="true">✳</span></h1></Reveal><Reveal className="hero-aside" delay={.15}><span className="hero-aside-label">GO SOMEWHERE.<br/>FEEL SOMETHING.</span><p>A clearer way to charge.<br/>A better way to get there.<br/>For wherever life takes you.</p><a className="text-link" href="#discover">This is AYAN<ArrowDown size={17}/></a></Reveal></div>
        <Reveal className="hero-visual" delay={.15}>
          <HeroFilm/>
          <div className="hero-image-shade"/>
          <div className="visual-topline"><span><span className="status-dot"/> THE WORLD IS STILL WORTH EXPLORING.</span><span className="visual-index">ELECTRIC. EVERY DAY.</span></div>
          <div className="journey-teaser"><div className="teaser-top"><span className="eyebrow">YOUR NEXT CHAPTER</span><span className="teaser-badge">CONCEPT PREVIEW</span></div><div className="teaser-route"><span>Mumbai</span><span className="route-dashes"><i/><i/><i/><Zap size={13}/><i/><i/><i/></span><span>Pune</span></div><div className="teaser-bottom"><span><Route size={16}/> A little charge. A lot of possibility.</span><button className="circle-button" aria-label="Open sample journey preview" onClick={openJourney}><ArrowUpRight size={21}/></button></div></div>
          <div className="visual-caption"><span>LESS HESITATION.</span><span>More horizon.</span></div>
        </Reveal>
        <div className="hero-bottom"><span>BUILT AROUND YOUR NEXT MOVE.</span><a href="#discover">SCROLL TO EXPLORE <ArrowDown size={14}/></a></div>
      </section>

      <div className="principles-strip"><div className="container principles"><span><Compass/>Find your charge.</span><span className="strip-star">✳</span><span><SlidersHorizontal/>Know your options.</span><span className="strip-star">✳</span><span><Route/>Go your own way.</span><span className="strip-star final-star">✳</span><span className="principle-note">A little clarity changes everything.</span></div></div>

      <section className="discovery-section" id="discover" aria-labelledby="discovery-title"><div className="container"><Reveal className="section-heading"><div><span className="eyebrow"><span className="tiny-square"/> SIMPLER BY DESIGN</span><h2 id="discovery-title">The road ahead.<br/><span>A little clearer.</span></h2></div><p>Less jumping between apps.<br/>More pieces falling into place.<br/>One thoughtful vision for your electric life.</p></Reveal>
        <Reveal className="feature-showcase"><div className="feature-visual"><RouteMap feature={activeFeature}/><div className="map-summary"><span className="summary-icon"><BatteryCharging size={23}/></span><div><strong>{activeFeature === 0 ? 'A stop that fits your day.' : activeFeature === 1 ? 'The details make the difference.' : 'A good plan goes a long way.'}</strong><span>{activeFeature === 0 ? 'Charging. Coffee. A moment to recharge.' : activeFeature === 1 ? 'Price, pace, and a little perspective.' : 'Your route, with a little room to breathe.'}</span></div><ArrowUpRight size={21}/></div></div><div className="feature-content"><div className="feature-tabs" role="tablist" aria-label="Explore AYAN concepts">{features.map((item,index)=><button key={item.name} id={`feature-tab-${index}`} role="tab" aria-selected={activeFeature===index} aria-controls="feature-panel" onClick={()=>setActiveFeature(index)} className={activeFeature===index?'active':''}>{item.name}</button>)}</div><div id="feature-panel" role="tabpanel" aria-labelledby={`feature-tab-${activeFeature}`} key={activeFeature} className="feature-panel"><span className="eyebrow feature-label">0{activeFeature+1} / {feature.label}</span><h3>{feature.title.split('\n').map((line,i)=><span key={i}>{line}<br/></span>)}</h3><p>{feature.description}</p><ul>{feature.highlights.map(item=><li key={item}><Check size={16}/>{item}</li>)}</ul><button className="text-link" onClick={openJourney}>{feature.button}<ArrowUpRight size={19}/></button></div><span className="development-note"><span className="status-dot"/> A look at what we’re building</span></div></Reveal>
      </div></section>

      <section className="every-ev-section container" id="every-ev" aria-labelledby="every-ev-title"><Reveal className="section-heading"><div><span className="eyebrow"><span className="tiny-square"/> DIFFERENT WHEELS. SHARED POSSIBILITIES.</span><h2 id="every-ev-title">Your kind of electric.<br/><span>Our kind of journey.</span></h2></div><p>The way you move is personal.<br/>The future we’re building<br/>has room for all of it.</p></Reveal><Reveal><div className="vehicle-tabs" role="tablist" aria-label="EV vehicle types">{vehicleOptions.map((item,index)=>{const Icon=item.icon;return <button key={item.name} role="tab" id={`vehicle-tab-${index}`} aria-controls="vehicle-panel" aria-selected={activeVehicle===index} className={activeVehicle===index?'active':''} onClick={()=>setActiveVehicle(index)}><Icon size={23}/><span>{item.name}</span><ArrowUpRight size={17}/></button>})}</div><div className="vehicle-showcase" id="vehicle-panel" role="tabpanel" aria-labelledby={`vehicle-tab-${activeVehicle}`}><div className="vehicle-image-wrap"><img src="/images/drive.jpg" alt="An electric car taking a winding road through a forest" width="1600" height="2400" loading="lazy"/><div className="vehicle-photo-overlay"/><span className="vehicle-photo-note">EVERY ROAD HAS A STORY.<br/><strong>Make it yours.</strong></span><span className="vehicle-photo-index">AYAN / IN MOTION</span></div><div className="vehicle-details" key={activeVehicle}><div className="vehicle-details-top"><span className="eyebrow">{vehicle.tag}</span><VehicleIcon size={37} strokeWidth={1.3}/></div><h3>{vehicle.title.split('\n').map((line,i)=><span key={i}>{line}<br/></span>)}</h3><p>{vehicle.description}</p><div className="vehicle-details-bottom"><span>{vehicle.range}</span><span className="vehicle-number">0{activeVehicle+1}<span>/ 04</span></span></div></div></div></Reveal></section>

      <section className="manifesto-section" id="our-direction" aria-labelledby="manifesto-title"><div className="container manifesto-grid"><Reveal className="manifesto-label"><span className="eyebrow"><span className="tiny-square"/> THE AYAN WAY</span><Compass size={62} strokeWidth={1}/><span>LESS FRICTION.<br/>MORE FREEDOM.</span></Reveal><Reveal className="manifesto-copy"><h2 id="manifesto-title">Going electric is a choice.<br/><span>Enjoying the journey<br/>should be a given.</span></h2><div className="manifesto-bottom"><p>We believe the next chapter of mobility should feel more human. Clearer information. Thoughtful choices. And the confidence to take the long way home.</p><a className="circle-button manifesto-arrow" href="#questions" aria-label="Learn more about AYAN"><ArrowDown size={25}/></a></div><div className="manifesto-tags"><span><MapPin size={14}/> India first.</span><span><BusFront size={15}/> Every EV in the vision.</span><span><ShieldCheck size={14}/> Clarity at the core.</span></div></Reveal></div></section>

      <section className="faq-section container" id="questions" aria-labelledby="faq-title"><Reveal className="faq-heading"><span className="eyebrow"><span className="tiny-square"/> A LITTLE MORE CLARITY</span><h2 id="faq-title">Good questions.<br/><span>Clear answers.</span></h2><span className="faq-note">A new platform. An open conversation.</span></Reveal><Reveal className="faq-list">{faqItems.map((item,index)=><div key={item.q} className={`faq-item ${openFaq===index?'is-open':''}`}><h3><button id={`faq-question-${index}`} aria-expanded={openFaq===index} aria-controls={`faq-answer-${index}`} onClick={()=>setOpenFaq(openFaq===index?null:index)}><span className="faq-number">0{index+1}</span><span>{item.q}</span>{openFaq===index?<Minus size={20}/>:<Plus size={20}/>}</button></h3><AnimatePresence initial={false}>{openFaq===index&&<motion.div id={`faq-answer-${index}`} role="region" aria-labelledby={`faq-question-${index}`} initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:.25}}><p>{item.a}</p></motion.div>}</AnimatePresence></div>)}</Reveal></section>

      <section className="closing-section container"><Reveal className="closing-inner"><div className="closing-top"><span className="eyebrow"><span className="tiny-square"/> YOUR NEXT CHAPTER STARTS WITH A LITTLE CURIOSITY.</span><span className="closing-star" aria-hidden="true">✳</span></div><div className="closing-main"><h2>Go on.<br/>Go your way.</h2><div><p>The destination is yours.<br/>Let’s make the journey feel electric.</p><button className="button button-dark" onClick={openJourney}>Get a feel for AYAN<ArrowUpRight size={20}/></button><span className="closing-note">Explore the concept. Imagine what’s next.</span></div></div></Reveal></section>
    </main>

    <LandingFooter/>
    {journeyOpen&&<JourneyDialog onClose={()=>setJourneyOpen(false)}/>}
  </>
}
