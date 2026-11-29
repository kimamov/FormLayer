import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import mermaid from 'astro-mermaid';
import { rehypeBasePath } from './rehype-base-path.mjs';

const base = '/FormLayer/';

export default defineConfig({
	site: 'https://kimamov.github.io',
	base,
	markdown: {
		rehypePlugins: [[rehypeBasePath, base]],
	},
	integrations: [
		mermaid({ autoTheme: true }),
		starlight({
			title: 'FormLayer',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/kimamov/FormLayer' }],
			sidebar: [
				{
					label: 'Getting Started',
					items: [
						{ label: 'Introduction', slug: 'guides/introduction' },
						{ label: 'Quick Start', slug: 'guides/quick-start' },
					],
				},
				{
					label: 'Guides',
					items: [
						{ label: 'Validation', slug: 'guides/validation' },
						{ label: 'Server Validation', slug: 'guides/server-validation' },
						{ label: 'Conditional Fields', slug: 'guides/conditional-fields' },
						{ label: 'Error Rendering', slug: 'guides/error-rendering' },
						{ label: 'Events & Hooks', slug: 'guides/events' },
						{ label: 'Loading State', slug: 'guides/loading-state' },
						{ label: 'Plugins', slug: 'guides/plugins' },
						{ label: 'Combobox', slug: 'guides/combobox' },
						{ label: 'Repeatable Groups', slug: 'guides/repeatable-groups' },
						{ label: 'Creating Custom Fields', slug: 'guides/custom-fields' },
						{ label: 'Standalone Fields', slug: 'guides/standalone-fields' },
					],
				},
				{
					label: 'TYPO3 Integration',
					items: [
						{ label: 'Setup', slug: 'guides/typo3-setup' },
						{ label: 'Multistep Forms', slug: 'guides/typo3-multistep' },
						{ label: 'Backend (PHP)', slug: 'guides/typo3-backend' },
					],
				},
				{
					label: 'Reference',
					items: [{ autogenerate: { directory: 'reference' } }],
				},
			],
		}),
	],
});
