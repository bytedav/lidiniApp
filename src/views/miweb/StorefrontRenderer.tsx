import React, { useMemo } from 'react';
import { Render } from '@measured/puck';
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
import { createLidiniPuckConfig } from './puckConfig';
import { miWebConfigToPuckData } from './puckAdapter';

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
  const categoryNames = useMemo(() => {
    const names = new Set<string>();
    (categoriesFull || []).forEach((c) => {
      if (c.isVisible !== false && c.name?.trim()) names.add(c.name.trim());
    });
    products.forEach((p) => {
      if (!p.isArchived && p.productType !== 'Oculto:' && p.category?.trim()) {
        names.add(p.category.trim());
      }
    });
    return Array.from(names);
  }, [categoriesFull, products]);

  const puckConfig = useMemo(
    () => createLidiniPuckConfig(categoryNames),
    [categoryNames]
  );

  const puckData = useMemo(
    () => miWebConfigToPuckData(config, settings),
    [config, settings]
  );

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
      <Render config={puckConfig} data={puckData} />
    </StorefrontProvider>
  );
};
