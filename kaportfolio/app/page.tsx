import Contact from "@/components/Contact";
import Hero from "@/components/Hero";
import Manifesto from "@/components/Manifesto";
import PageTransition from "@/components/PageTransition";
import TwoWorlds from "@/components/TwoWorlds";
import WorkList from "@/components/WorkList";
import { getCalendar } from "@/lib/calendar";

export default async function Home() {
  const { studyYear } = await getCalendar();
  return (
    <PageTransition>
      <main>
        <Hero />
        <section id="about" aria-label="About" className="relative -mt-[50vh] px-page pt-[12vh] pb-[36vh]">
          <Manifesto text="I write software as [Kapas3T] and make art as [_CX]. Taking things apart until they [feel right]." />
        </section>
        <TwoWorlds studyYear={studyYear} />
        <WorkList />
        <Contact />
      </main>
    </PageTransition>
  );
}
