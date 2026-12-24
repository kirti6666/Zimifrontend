/* Bundled plain-text policy: readable before sign-in and without a network. */
window.ZimiPrivacy = (() => {
  const policy = __PRIVACY_POLICY__;
  const paragraphs = values => (values || []).map(value => `<p>${esc(value)}</p>`).join('');
  const bullets = values => values?.length ? `<ul>${values.map(value => `<li>${esc(value)}</li>`).join('')}</ul>` : '';
  const links = values => (values || []).map(link => `<p class="zp-policy-reference"><strong>${esc(link.label)}</strong><span class="zp-policy-address">${esc(link.href.replace(/^mailto:/i, ''))}</span></p>`).join('');
  function render() {
    return `<article class="zp-policy" aria-label="${esc(policy.title)}">
      <p class="zp-policy-date">Last updated: ${esc(policy.lastUpdated)}</p>
      ${paragraphs(policy.introduction)}
      ${policy.sections.map((section, index) => `<section aria-labelledby="zp-policy-section-${index}">
        <h2 id="zp-policy-section-${index}">${esc(section.title)}</h2>
        ${paragraphs(section.paragraphs)}${bullets(section.bullets)}
        ${(section.subsections || []).map(subsection => `<div class="zp-policy-subsection"><h3>${esc(subsection.title)}</h3>${paragraphs(subsection.paragraphs)}${bullets(subsection.bullets)}</div>`).join('')}
        ${links(section.links)}
      </section>`).join('')}
      <p class="zp-policy-reference"><strong>Online version</strong><span class="zp-policy-address">${esc(policy.canonicalUrl)}</span></p>
    </article>`;
  }
  function open() {
    if (S.v === 'login' && S.auth?.busy) return;
    zpOpen('privacy-policy');
  }
  return { open, render };
})();
