// Public display content only. Auth identities and permissions come from Supabase.
export const demoProfiles = [
  {
    username: 'emma',
    name: 'Emma Tan',
    title: 'Insulated Water Bottle',
    category: 'Water bottle',
    condition: 'Like new',
    description:
      'A reusable insulated stainless steel water bottle received as a Christmas gift. Never used.',
    wants: ['Headphones', 'Backpack', 'Power bank'],
  },
  {
    username: 'alex',
    name: 'Alex Lim',
    title: 'Wireless Headphones',
    category: 'Headphones',
    condition: 'Excellent',
    description: 'Wireless over-ear headphones with excellent sound quality and original packaging.',
    wants: ['Water bottle', 'Coffee mug', 'Umbrella'],
  },
  {
    username: 'priya',
    name: 'Priya Sharma',
    title: 'Everyday Backpack',
    category: 'Backpack',
    condition: 'Like new',
    description:
      'A stylish everyday backpack with multiple compartments. Received as a gift but already owns one.',
    wants: ['Power bank', 'Wireless mouse', 'Notebook'],
  },
  {
    username: 'daniel',
    name: 'Daniel Lee',
    title: 'Portable Power Bank',
    category: 'Power bank',
    condition: 'Excellent',
    description: 'A compact 10,000 mAh portable charger, perfect for everyday travel.',
    wants: ['Backpack', 'Travel bag', 'Headphones'],
  },
].map((profile) => ({
  ...profile,
  avatar: '/presenters/' + profile.username + '-avatar.jpg',
  photo: '/presenters/' + profile.username + '-item.jpg',
}))
