import Contact from "@/components/Contact";
import Hero from "@/components/Hero";
import Manifesto from "@/components/Manifesto";
import TwoWorlds from "@/components/TwoWorlds";
import WorkList from "@/components/WorkList";

export default function Home() {
  return (
    <main>
      <Hero />
      <section id="about" aria-label="About" className="relative -mt-[50vh] px-page pt-[12vh] pb-[36vh]">
        <Manifesto text="I write software as [Kapas3T] and make art as [_CX]. Taking things apart until they [feel right]." />
      </section>
      <TwoWorlds />
      <WorkList />
      <Contact />
    </main>
  );
}
