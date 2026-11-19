import React from 'react';
import {
  MiWebBlock,
  MiWebConfig,
  MiWebLiveDbContext,
  MiWebSectionKey,
  Product,
  StoreCategoryItem,
  StoreSettings,
} from '../../types';
import { StorefrontProvider } from './StorefrontContext';
import { StorefrontBlocksView } from './StorefrontBlocks';

interface StorefrontRendererProps {
  settings: StoreSettings;
  products: Product[];
  config: MiWebConfig;
  categoriesFull?: StoreCategoryItem[];
  dbContext?: MiWebLiveDbContext | null;
  viewport?: 'mobile' | 'desktop';
  editMode?: boolean;
  selectedSection?: MiWebSectionKey | null;
  selectedBlockId?: string | null;
  onSelectSection?: (section: MiWebSectionKey) => void;
  onSelectBlock?: (block: MiWebBlock) => void;
}

export const StorefrontRenderer: React.FC<StorefrontRendererProps> = ({
  settings,
  products,
  config,
  categoriesFull,
  dbContext = null,
  viewport = 'mobile',
  editMode = false,
}) => {
  return (
    <StorefrontProvider
      settings={settings}
      products={products}
      config={config}
      categoriesFull={categoriesFull}
      dbContext={dbContext}
      viewport={viewport}
      editMode={editMode}
    >
      <StorefrontBlocksView config={config} settings={settings} />
    </StorefrontProvider>
  );
};

