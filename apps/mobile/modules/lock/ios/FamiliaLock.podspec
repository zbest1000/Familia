# Builds the iPhone part of this module into the app. Nothing here goes to anyone else, so the version
# and the address say nothing.
Pod::Spec.new do |s|
  s.name           = 'FamiliaLock'
  s.version        = '1.0.0'
  s.summary        = 'The cover of the app, and the time since the phone was started'
  s.description    = 'The cover of the app in the list of recent apps, and the time since the start'
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Familia'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = '*.swift'
end
