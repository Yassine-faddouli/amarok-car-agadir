# One place for the site's address: python3 tools/address.py https://www.example.com
# Rewrites it in every page, robots.txt and sitemap.xml, then refreshes the ?v= marks of the assets.
import re,glob,hashlib,sys
new=sys.argv[1].rstrip('/');assert re.match(r'https://[a-z0-9.-]+$',new)
old=re.search(r'Sitemap: (https://[^/]+)/',open('public/robots.txt').read())[1];n=0
for f in glob.glob('public/*.html')+['public/robots.txt','public/sitemap.xml','server/store.js','vercel.json']:
    s=open(f).read();t=s.replace(old,new)
    t=re.sub(r'(assets/([\w.-]+)\?v=)([0-9a-f]{8})',lambda m:m[1]+hashlib.md5(open('public/assets/'+m[2],'rb').read()).hexdigest()[:8],t)
    if s!=t:open(f,'w').write(t);n+=1
print(old,'->',new,n,'files')
