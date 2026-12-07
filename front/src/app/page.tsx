'use client';

import { useState, useEffect } from 'react';
import Layout from '@/components/layout/Layout';
import { HeroSection } from '@/components/landing/HeroSection';
import { StatsSection } from '@/components/landing/StatsSection';
import { FeaturesSection } from '@/components/landing/FeaturesSection';
import { HowItWorksSection } from '@/components/landing/HowItWorksSection';
import { BenefitsSection } from '@/components/landing/BenefitsSection';
import { PricingSection } from '@/components/landing/PricingSection';
import { FaqSection } from '@/components/landing/FaqSection';
import { LuminaSection } from '@/components/landing/LuminaSection';
import { RegisterModal } from '@/components/landing/RegisterModal';
import { LandingNavbar } from '@/components/landing/LandingNavbar';

export default function HomePage() {
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const handler = () => setShowModal(true);
    window.addEventListener('open-register-modal', handler);
    return () => window.removeEventListener('open-register-modal', handler);
  }, []);

  return (
    <Layout showFooter hideNav>
      <LandingNavbar onOpenRegister={() => setShowModal(true)} />
      <div className="pt-16">
        <HeroSection onOpenRegister={() => setShowModal(true)} />
        <StatsSection />
        <FeaturesSection onOpenRegister={() => setShowModal(true)} />
        <HowItWorksSection />
        <BenefitsSection onOpenRegister={() => setShowModal(true)} />
        <PricingSection onOpenRegister={() => setShowModal(true)} />
        <FaqSection />
        <LuminaSection />
      </div>
      <RegisterModal open={showModal} onClose={() => setShowModal(false)} />
    </Layout>
  );
}
