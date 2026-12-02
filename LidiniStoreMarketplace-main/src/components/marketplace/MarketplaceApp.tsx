import React from 'react';
import { MarketplaceProvider, useMarketplace } from '../../context/MarketplaceContext';
import { MarketplaceShell } from './MarketplaceShell';
import { MarketplaceHome } from './MarketplaceHome';
import { MarketplaceExplore } from './MarketplaceExplore';
import { MarketplaceDeals } from './MarketplaceDeals';
import { MarketplaceStoreView } from './MarketplaceStoreView';
import { MarketplaceProductView } from './MarketplaceProductView';
import { MarketplaceSavedView } from './MarketplaceSavedView';
import { ExpressCheckoutModal, MarketplaceCartView } from './MarketplaceCartView';
import { MarketplaceOrdersView } from './MarketplaceOrdersView';
import { MarketplaceAccountView } from './MarketplaceAccountView';
import { MarketplaceSearchView } from './MarketplaceSearchView';

const MarketplaceRouterContent: React.FC = () => {
  const { route } = useMarketplace();

  const renderSection = () => {
    switch (route.section) {
      case 'home':
        return <MarketplaceHome />;
      case 'explore':
      case 'category':
      case 'curation':
        return <MarketplaceExplore />;
      case 'deals':
        return <MarketplaceDeals />;
      case 'store':
      case 'store_collection':
        return <MarketplaceStoreView />;
      case 'product':
        return <MarketplaceProductView />;
      case 'saved':
        return <MarketplaceSavedView />;
      case 'cart':
        return <MarketplaceCartView />;
      case 'orders':
      case 'orders_archived':
        return <MarketplaceOrdersView />;
      case 'account':
      case 'account_profile':
      case 'account_security':
      case 'account_connections':
      case 'account_privacy':
      case 'account_help':
      case 'delete_account':
        return <MarketplaceAccountView />;
      case 'search':
        return <MarketplaceSearchView />;
      default:
        return <MarketplaceHome />;
    }
  };

  return (
    <>
      <MarketplaceShell
        hideFloatingSearch={
          route.section === 'store' || route.section === 'store_collection'
        }
      >
        {renderSection()}
      </MarketplaceShell>
      <ExpressCheckoutModal />
    </>
  );
};

export const MarketplaceApp: React.FC = () => {
  return (
    <MarketplaceProvider>
      <MarketplaceRouterContent />
    </MarketplaceProvider>
  );
};

export default MarketplaceApp;
